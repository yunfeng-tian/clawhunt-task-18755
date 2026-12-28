# Verifier（验收脚本）

独立编写的黑盒验收脚本，用来判「工单管理系统：标签体系 + 组合筛选 + 批量改状态与操作历史」这道题：

- **API 套件**（`api.test.mjs`，`node:test`，仅用 `fetch`）：启动被测后端后，只通过 HTTP 断言对外契约；
- **UI 套件**（`ui/verifier.spec.ts`，Angular TestBed + `HttpTestingController`，jsdom）：只通过 DOM（`aria-label` / `data-testid`）与 HTTP 层驱动组件，不访问组件私有字段；
- **编排器**（`run.mjs`）：构建并启动后端（随机端口 + 全新临时 SQLite 文件）→ 跑 API 套件 → 把 UI 套件复制到前端 `src/app/__verifier__/` 跑 `ng test --watch=false` → 汇总判定。

## 前置

```bash
cd workspace/backend  && npm ci
cd workspace/frontend && npm ci
```

## 用法

```bash
# 在仓库根目录执行（或任意目录，用 --target 指定 workspace 路径）
node verifier/run.mjs --mode baseline --target workspace   # 初始 workspace：REG 全过、NEW 全挂
node verifier/run.mjs --mode solution --target workspace   # 参考解：全部通过
node verifier/run.mjs --mode submission --target <dir>     # 任意候选实现：全部通过才算通过

# 可选
node verifier/run.mjs --mode solution --skip-ui            # 只跑 API 套件
node verifier/run.mjs --mode solution --skip-api           # 只跑 UI 套件
node verifier/run.mjs --mode solution --json result.json   # 额外输出机器可读结果
```

判定逻辑（退出码 0 = 通过）：

| mode | 期望 |
|---|---|
| `baseline` | 所有 `REG` / `UI-REG` 用例 **通过**，所有 `NEW` / `UI-NEW` 用例 **失败** |
| `solution` / `submission` | 全部用例 **通过**（回归 + 新功能） |

## 用例清单（24 条）

### API 套件（18 条）

**REG —— 既有行为回归（初始 workspace 就应通过）**

1. `REG health endpoint`
2. `REG list tickets default paging`
3. `REG filters and paging`
4. `REG invalid queries return 400`
5. `REG ticket create / read / patch / delete`
6. `REG comments add and list`
7. `REG unknown ticket returns 404`

**NEW —— 本题要求的新功能（初始 workspace 必挂）**

8. `NEW tags CRUD`（201 / 409 重名 / 400 非法（名、颜色）/ 列表 ticketCount / 204 删除 / 404 再删）
9. `NEW tags attach and detach on a ticket`（挂/解、幂等、404/400 校验、详情 `tags: []`）
10. `NEW tag filter combined with q and status`（`tag` 大小写不敏感；与 `status`、`q` 组合为 AND）
11. `NEW tag filter pagination and total`（过滤后分页 + total 正确；越界页 `items: []`；未知 tag → total 0）
12. `NEW history on status change via PATCH`（from/to/actor；同状态不重复写；详情含 `history`/`tags`）
13. `NEW history on tag add and remove, newest first`（`tag_added` / `tag_removed`、最新在前顺序）
14. `NEW bulk status happy path with unchanged and notFound`（updated/unchanged/notFound；重复 id 去重；默认 actor `batch`）
15. `NEW bulk status validation and atomicity`（空 ids / 缺 ids / 非法 status / 非数字 id / 非字符串 actor → 400，且不产生任何变更）
16. `NEW bulk status with explicit actor is recorded`
17. `NEW tag ticketCount and tag delete detaches from tickets`
18. `NEW performance: filtered list p95 under 500 ms`（20 次过滤请求 p95 < 500ms + 结果正确）

### UI 套件（6 条）

**UI-REG —— 既有界面行为（初始 workspace 就应通过）**

1. `UI-REG list renders tickets and filters by status`（状态筛选经 DOM 触发请求并重置 page=1）
2. `UI-REG search input sends q and resets to page 1`
3. `UI-REG detail renders the ticket and its comments`

**UI-NEW —— 新界面（初始 workspace 必挂）**

4. `UI-NEW list renders tag chips and filters by tag`（标签 chips、点击选中带 `tag` 参数且 page=1、再点取消）
5. `UI-NEW list bulk status change and undo`（勾选两行 → 选 `done` → 点应用 → 断言 `POST /api/tickets/bulk-status {ids:[1,2],status:"done"}` → 结果含 `已更新 2` → 点撤销 → `POST {ids:[1,2],status:"open"}` → 结果含 `已撤销`）
6. `UI-NEW detail shows tags and history, adds and removes a tag`（历史条目 2 条、`tag-remove-<name>` → DELETE、`tag-add-select`+`tag-add-button` → POST `{tagId}`）

## 为什么能同时做到「不完整实现不通过」与「不同正确实现均通过」

- **不绑定内部实现**：API 用例只发 HTTP 请求、读状态码与 JSON；UI 用例只用 DOM 上的 `aria-label` / `data-testid` 与 `HttpTestingController` 拦截到的请求。不 import 被测代码、不查数据库表结构、不断言函数名或内部字段名。
- **存储自由**：标签可以存成独立关联表，也可以存 JSON 列；历史可以在 service 里写，也可以用触发器/拦截器写——只要 HTTP 契约与 `data-testid` 契约一致就通过。
- **部分实现会挂对应用例**：例如只做标签没做批量，则 #14–#16 与 `UI-NEW bulk ...` 失败；只做后端不做前端，则 3 条 `UI-NEW` 失败；`--mode solution` 要求 24/24 全过，因此任何一项缺失都不通过。
- **规避测试不通过**：
  - 所有写操作都创建/使用**新的** id（例如 `REG ticket create` 自增 id、各 NEW 用例动态创建的标签），把响应写死成固定值会在后续用例（如 `GET /tickets?tag=...` 结果、`/tags` 列表、`history`）上失败；
  - 回归用例（REG）用初始种子数据的确定值（total=60、status=open 共 20 条），改坏既有逻辑会立刻失败；
  - 校验类断言（400/404/409）和幂等性断言（重复挂、重复删）无法用「无条件返回 200」蒙混；
  - 性能护栏用例在同一个服务上连发 20 次请求，`N+1` 或全表扫描实现可能触发阈值失败。
- **verifier 自身独立**：`verifier/` 与 `workspace/` 无代码耦合；`run.mjs` 每次用随机端口 + 全新临时 SQLite（`DB_PATH`）启动后端，结果可重复。
