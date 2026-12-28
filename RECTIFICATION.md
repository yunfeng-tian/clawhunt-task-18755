# 第二轮审查整改清单（RECTIFICATION）

- 基线 commit：`d76d6af803064c68f6a15cfaaf5d0ae51c392021`
- 范围：仅修复验收漏洞、补验收覆盖、重新验证与归档；**未扩大原订单功能范围、未重构架构、未新增 Docker/PostgreSQL 等外部服务、未 force push**
- `workspace/` 保持初始解题状态（只有 `package.json` 的 `engines` 声明与 `README.md` 文档更新属于初始工作区内容）

## 第一批：必须整改

### 1. `verifier/run.mjs` 错误放行问题（已修复）

| 要求 | 整改 | 位置 |
|---|---|---|
| 后端构建/启动失败必须判定失败 | 构建失败、`dist/main.js` 缺失、60s 内 `/api/health` 不就绪、套件运行中后端进程退出、套件后 `/api/health` 不可达 → 全部进入 `infra` 列表；`evaluate()` 见任何 `infra` 即 `verdict=false` | `verifier/run.mjs`、`verifier/lib.mjs` |
| 测试数量、名称及分组必须完整，禁止缺失/重复/异常退出后判定通过 | 新增 `verifier/manifest.json`（29 条用例的精确名称与分组）；`evaluate()` 逐条核对：缺用例 / 重复 / 多出未知用例 / 数量不符 / TAP `cancelled>0` / `skipped>0` / `todo>0` / TAP `# tests` 与 manifest 不一致 → 一律 NOT MET；UI 侧同样按 manifest 核对 `[VERIFIER] PASS|FAIL` 行 | `verifier/lib.mjs` `evaluate()`，`verifier/run.mjs` |
| baseline 模式区分预期的新功能断言失败与基础设施异常 | TAP 解析为每条失败打 `failureKind`：`assertion`（`ERR_ASSERTION`/`AssertionError`）/ `infra`（`ECONNREFUSED`、`fetch failed`、超时等）/ `other`；baseline 要求 REG 全过、NEW 全挂且 **不得以 `<infra>` 失败**；输出中以 `<assertion>` / `<infra>` 标注 | `verifier/lib.mjs` `parseTap()` / `evaluate()` |
| skip 模式不得被描述为完整验收通过 | `--skip-api` / `--skip-ui` 时输出 `PARTIAL — … NOT a complete acceptance run`，JSON `partial=true` 且 `verdict=false`，退出码 `3`；退出码约定写入 `verifier/README.md` 与 `README.md` | `verifier/run.mjs` |
| 增加 verifier 自身的故障注入测试 | 新增 `verifier/selftest.mjs`：15 条判定逻辑单测（缺/重/多/汇总不符/cancelled/infra/partial/baseline 各分支）+ `--integration` 4 条真实故障注入（baseline sanity、初始 workspace 跑 solution → NOT MET、后端注入语法错误 → 构建失败 NOT MET、把默认 pageSize 10→20 破坏回归 → baseline NOT MET）；注入在 `finally` 中恢复文件 | `verifier/selftest.mjs` |

### 2. 跨页选择导致批量撤销遗漏（已修复）

- 前端参考解采用**当前页选择模式**：`ticket-list.ts` 的 `onSearchInput` / `onStatusChange` / `onTagClick` / `prevPage` / `nextPage` 均调用 `clearSelection()` 清空已选；
- 撤销按 `lastBulk` 中原状态分组（Map<status, ids>），**混合原状态分别发 `bulk-status` 请求**改回各自原状态；
- `TASK.md` F5 增加「当前页选择模式」与「混合原状态撤销」契约；verifier 新增 `UI-NEW selection is cleared on page change and filter change` 与 `UI-NEW list bulk status change and undo (mixed original statuses)`（断言撤销发出 2 条请求：`[1]→open` 与 `[2]→in_progress`）。

### 3. 参考解对 `color`、`actor` 非法入参的校验（已修复）

- `createTag`：仅当 `color` 字段**不存在**时取缺省 `#64748b`；`''`、`null`、非字符串、不匹配 `^#[0-9a-fA-F]{6}$` 一律 400；
- `validateActor`：仅当 `actor` 字段**不存在**时取缺省；提供则必须是字符串且 trim 后 1–60 字，否则 400（`''`、空白、`null`、数字、超长均 400）；
- `PATCH /api/tickets/:id` 在事务开头即校验 `actor`（**即使不改变状态**也校验）；
- `DELETE /api/tickets/:id/tags/:tagId?actor=`、`POST /api/tickets/:id/tags`、`POST /api/tickets/bulk-status` 适用同一规则；
- `TASK.md` F1/F3/F4 同步写明「字段不存在才取缺省值」；
- verifier 新增 `NEW tag validation rejects invalid name color and actor` 覆盖上述全部非法入参。

## 第二批：完善验收覆盖

### 4. 新增测试（总数 24 → 29 条）

| 新增/加强 | 用例 |
|---|---|
| 混合原始状态批量撤销 | API：`NEW bulk status mixed original statuses`（open/in_progress/done 混合→统一改→各自 from→再按原状态改回、历史累加）；UI：`UI-NEW list bulk status change and undo (mixed original statuses)`（撤销分两组请求） |
| 三条件组合筛选 | `NEW tag filter combined with q and status`（tag + status + q；缺任一条件不命中；tag 大小写不敏感） |
| 结果顺序 | `NEW list order and tags order`（列表 createdAt DESC,id DESC；工单 tags 按 name 升序；`GET /tags` 按 name 升序）+ 历史顺序断言（`NEW history on tag add and remove, newest first`） |
| 历史幂等性 | `NEW history idempotency`（重复挂/重复解/同状态 PATCH 均不新增） |
| 非法入参 | `NEW tag validation rejects invalid name color and actor`、`NEW bulk status validation and atomicity`（扩展非法 actor/ids/status 及原子性） |
| 当前页选择 | `UI-NEW selection is cleared on page change and filter change` |

### 5. 检查/放宽超出 TASK.md 契约的内部实现限制

- `bulk-status` 的 `updated`/`unchanged`/`notFound` 改为**集合比较（顺序不限）**，`TASK.md` 同步写明「顺序不限，不得重复、不得遗漏」；
- UI `bulk-status` 请求体只校验 `ids`（顺序无关）与 `status`，**允许实现附带 `actor` 等可选字段**；
- UI `POST /tickets/:id/tags` 只校验 `tagId`（不限制额外字段）；列表刷新只要求发出 `GET /api/tickets`（不限制是否额外刷新 `/api/tags`）；
- 未降低正确性：校验/幂等/原子性/顺序/历史完整性断言保留并加强。

### 6. 使用动态创建的工单与标签加强关键测试

- 全部 15 条 NEW API 用例均通过 `POST /api/tickets`、`POST /api/tags` 现场创建数据并在结束时清理（不再引用固定种子 id 的状态期望）；
- 种子数据只用于 REG 的默认分页/筛选基线（`total=60`、`status=open → 20` 等初始契约）。

## 第三批：重新验证与归档

### 7. 干净工作区 `npm ci` 与依赖/Node 兼容性

- 从 GitHub 重新 clone 到干净目录 → 后端/前端分别 `npm ci` → 成功；`package-lock.json` 锁定版本生效；
- Node 兼容性：`better-sqlite3@13.2.0` 要求 `>=22`，Angular CLI 21 要求 `^20.19 || ^22.12 || >=24` → 交集 `^22.12.0 || >=24.0.0`，已在两个 `package.json` 的 `engines` 中声明（实测 Node v24.14.1）。

### 8. 完整复核

- 初始 workspace：`npm test`（后端 3 passed）、`ng test`（前端 2 passed）、`nest build`、`ng build`、verifier `--mode baseline`（REG 10/10，NEW 0/19，退出码 0）；
- 参考解：`apply.mjs` → verifier `--mode solution`（29/29，退出码 0），后端/前端既有测试仍通过；
- `selftest.mjs --integration` 全部通过；
- 全部命令、退出码、测试数量、实际性能数值（p95）与原始输出记录在 `VERIFICATION.md`（个人路径已替换为 `<repo>` 等占位符）。

### 9. 文档一致

- 同步校对 `TASK.md`、`README.md`、`verifier/README.md`、`reference-solution/README.md`、`workspace/README.md`、`sources.md`：命令、用例数量（29）、退出码（0/1/2/3）、Node engines、`apply.mjs` 与手工 `git apply` 命令保持一致。

## 交付限制核对

| 限制 | 状态 |
|---|---|
| 保持 workspace 为初始解题状态 | ✅ 提交后 `workspace/` 即初始状态（无 tags/bulk-status/history 实现；`git status` 干净） |
| 不增加 Docker、PostgreSQL 或其他外部服务 | ✅ 仍然只有 SQLite 本地文件 |
| 不修改原始订单约定的业务范围 | ✅ 仅按要求增加校验与测试/文档，题目范围不变 |
| 保留已提交版本及 Git 历史，不 force push | ✅ 在 `d76d6af` 之上追加常规 commit，`git push` 普通推送 |
| 外部审查通过前不自动撤回订单或重新提交平台交付 | ✅ 仅提交 GitHub 仓库，未调用平台任何写接口 |
