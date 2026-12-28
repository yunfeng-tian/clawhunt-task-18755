# Verifier（验收脚本）

独立编写的黑盒验收脚本，用来判「工单管理系统：标签体系 + 组合筛选 + 批量改状态与操作历史」这道题：

- **API 套件**（`api.test.mjs`，`node:test`，仅用 `fetch`）：启动被测后端后，只通过 HTTP 断言对外契约；
- **UI 套件**（`ui/verifier.spec.ts`，Angular TestBed + `HttpTestingController`，jsdom）：只通过 DOM（`aria-label` / `data-testid`）与 HTTP 层驱动组件，不访问组件私有字段；
- **既有单元测试**（`workspace/backend` 的 vitest + `workspace/frontend` 的既有 spec）：独立运行、独立验收，不算作新功能用例，但必须全部通过；
- **编排器**（`run.mjs` + `lib.mjs`）：跑既有单元测试 → 构建并启动后端（随机端口 + 全新临时 SQLite 文件）→ 跑 API 套件 → 把 UI 套件复制到前端 `src/app/__verifier__/` 跑 `ng test --watch=false` → 按 `manifest.json` 校验用例完整性、子进程结果与测试汇总 → 汇总判定；
- **清单**（`manifest.json`，`verifier-manifest-v3`）：全部检查项的名称与分组（API 22 条：7 REG + 15 NEW；UI 7 条：3 UI-REG + 4 UI-NEW；既有单元测试 4 项（后端 3 + 前端 1 组共 2 个 spec）；合计 **33 项**）；
- **自检**（`selftest.mjs`）：对 verifier 自身做故障注入测试（见下）。

## 前置

```bash
cd workspace/backend  && npm ci
cd workspace/frontend && npm ci
```

## 用法

```bash
# 在仓库根目录执行（也支持任意目录，用 --target 指定 workspace 路径）
node verifier/run.mjs --mode baseline   --target workspace   # 初始 workspace：REG 全过、NEW 全挂
node verifier/run.mjs --mode solution   --target workspace   # 参考解：全部通过
node verifier/run.mjs --mode submission --target <workspace> # 任意候选实现：全部通过才算通过

# 可选参数
node verifier/run.mjs --mode solution --json result.json     # 额外输出机器可读结果（含每条用例、runners、TAP/vitest 汇总与诊断信息）
node verifier/run.mjs --mode baseline --skip-ui               # 只跑 API 套件（PARTIAL 运行，见下）
node verifier/run.mjs --mode baseline --skip-api              # 只跑 UI 套件（PARTIAL 运行，见下）

# verifier 自检（故障注入）
node verifier/selftest.mjs                 # 判定逻辑单测（快）
node verifier/selftest.mjs --integration   # 追加真实故障注入（约 5–10 分钟）
```

### 退出码与判定

| 退出码 | 含义 |
|---:|---|
| 0 | 完整运行且判定通过（`verifier: mode=... ` 无 skip；`VERDICT: OK`） |
| 1 | 完整运行但判定不通过（`VERDICT: NOT MET`，并打印 reasons） |
| 2 | 前置条件缺失（如未 `npm ci`）或参数错误 |
| 3 | **PARTIAL**：使用了 `--skip-api` / `--skip-ui`；**不算完整验收**（输出会明确写 `PARTIAL — ... NOT a complete acceptance run`，JSON 中 `partial=true`、`verdict=false`） |

| mode | 期望 |
|---|---|
| `baseline` | 所有 `REG` / `UI-REG` 用例 **通过**；所有 `NEW` / `UI-NEW` 用例 **失败且失败类型必须是断言类**（`<assertion>`；`<infra>` 与其它非断言类错误一律拒绝）；既有单元测试 4/4 通过；API / UI 两个子进程退出码必须为 **1**（`node:test` / vitest 有失败用例时的正常退出码） |
| `solution` / `submission` | 全部 33 项（API 22 + UI 7 + 既有单元测试 4）**通过**；API / UI 两个子进程退出码必须为 **0** |

### 失败即否决（fail-closed）规则

`run.mjs` 只有在下列检查全部通过时才可能给出 `VERDICT: OK`：

1. 后端 `npm run build` 成功且产出 `dist/main.js`；后端能启动并在 60s 内 `/api/health` 200；
2. API 套件运行期间后端进程没有退出，套件结束后 `/api/health` 仍 200；
3. API 套件 TAP 结果的 **用例名称/分组/数量与 `manifest.json` 完全一致**（缺一条、多一条、重复、改名、被 skip/cancel 都会判 NOT MET）；
4. API 套件 TAP 输出必须包含计划行 `1..N`、以及 `# tests` / `# pass` / `# fail` / `# cancelled` / `# skipped` / `# todo` 汇总，且 `tests` / `pass` / `fail` 与解析出的用例数、通过数、失败数一一吻合，`cancelled` / `skipped` / `todo` 必须为 0；
5. **子进程结果纳入判定**：API 与 UI 两个测试进程的退出码、被信号终止、启动失败（`spawn error`）都会进入原因列表——
   - `solution` / `submission` 模式要求退出码 **0**；
   - `baseline` 模式要求退出码 **1**（用例失败时的正常退出码），退出码 0 / 其它非零 / 被信号杀死都判 NOT MET；
   - 因此：**即使所有预定用例都打印了 PASS，只要测试进程异常退出或退出码非零，一律 NOT MET**；
6. **测试运行器结果也要核对**：UI 套件（`ng test --watch=false`）的 vitest 汇总行 `Tests  N passed (N)` 中的 `total` / `passed` / `failed` / `skipped` / `todo` 必须等于 `verifier UI 用例结果 + workspace 前端单测实际通过数`（缺省为随附的 2 个）；汇总行缺失或不吻合都判 NOT MET；
7. **既有单元测试独立验收（允许解题者新增）**：后端 `npx vitest run --reporter=json`（随附 3 条）与前端 `npx ng test --watch=false`（随附 `src/app/app.spec.ts` 的 2 条）各自运行并进入判定——
   - 随附/既有单元测试**必须存在（各恰好 1 次）、通过且未被跳过**；被删除或改名 → `unit: missing required test` → NOT MET；
   - 解题者**可以新增自己的单元测试**（后端 `*.spec.ts`、前端 `*.spec.ts`）：新增测试会被允许并同样要求通过（被跳过或失败 → NOT MET），**不会因为测试数量增加而被拒绝**；
   - 运行器退出码非 0、JSON 报告缺失/不可解析 → 判 NOT MET；
8. **baseline 区分三类失败**：API 侧由 TAP 输出解析 `failureKind`，UI 侧由 `[VERIFIER] FAIL <name> :: <detail>` 的报错文本解析（`AssertionError` / `expected … to …` → `assertion`；连接类错误 → `infra`；其它如 `TypeError`、`ReferenceError`、运行器异常 → `other`，**不再一律当作断言失败**）。NEW/UI-NEW 用例必须以 `<assertion>` 失败；`<infra>` 与 `other` 都判 NOT MET（原因文本分别标明）；REG/UI-REG 用例失败同样判 NOT MET；
9. 任何构建/启动/解析失败都会进入 `infra` 原因列表并直接判定 NOT MET（不会因为“没跑到的用例都算过”而放行）；
10. `--skip-api` / `--skip-ui` 模式下结果恒为 PARTIAL（`verdict=false`，退出码 3），不会被描述成完整验收通过。

### 结果输出

`run.mjs` 会在标准输出打印：

```
REG: 10/10 pass | NEW: 19/19 pass | UNIT: 4/4 pass | total 33
runners: api=0 ui=0
```

`runners` 行为两个测试子进程的实际退出码（被信号终止时显示 `exit/signal`），JSON 结果里另有 `runners`、`tapSummary`、`uiSummary`、`workspaceFrontendTests` 与 `results` 字段可供核对。

## 用例清单（33 项，与 `manifest.json` 一一对应）

### API 套件（22 条）

**REG —— 既有行为回归（初始 workspace 就应通过，7 条）**

1. `REG health endpoint`
2. `REG list tickets default paging`（种子数据：60 条、page=1、pageSize=10、字段完整）
3. `REG filters and paging`（`status=open` 共 20 条；`q`；第 2 页；越界页 `items: []`）
4. `REG invalid queries return 400`（非法 status / page=0 / pageSize=51）
5. `REG unknown ticket returns 404`
6. `REG ticket create / read / patch / delete`（动态创建）
7. `REG comments add and list`（动态创建工单）

**NEW —— 本题要求的新功能（初始 workspace 必挂，15 条；全部用 API 现场创建的工单/标签，不依赖种子数据）**

8. `NEW tags CRUD`（201 / 重名 409 / 列表 ticketCount / 204 删除 / 404 再删 / 缺省色）
9. `NEW tag validation rejects invalid name color and actor`（name 空/超长；color `red`/`#fff`/`#gggggg`/`''`/` #aabbcc`/`123`/`null` 均 400，仅缺省取 `#64748b`，合法值返回小写；`actor` 在 POST tags / PATCH（含未改状态的 PATCH）/ DELETE query / bulk-status 的 `''`、空白、61 字、数字、null 均 400）
10. `NEW tags attach and detach on a ticket`（挂/解、幂等、404/400、详情 `tags: []`）
11. `NEW tag filter combined with q and status`（**三条件组合**：tag + status + q；tag 大小写不敏感；缺任一条件不命中）
12. `NEW tag filter pagination and total`（3 条动态工单逐页取完、越界页 `items: []`、未知 tag → total 0）
13. `NEW list order and tags order`（列表 `createdAt DESC, id DESC` 最新在前；工单 tags 按 name 升序（大小写不敏感）；`GET /tags` 按 name 升序）
14. `NEW history on status change via PATCH`（from/to/actor；同状态不新增；`GET /history` 404；详情含 `tags`/`history`；默认 actor `system`）
15. `NEW history on tag add and remove, newest first`（`tag_added`/`tag_removed`；DELETE query `actor`；最新在前顺序）
16. `NEW history idempotency`（重复挂/重复解/同状态 PATCH 均不新增历史）
17. `NEW bulk status happy path with unchanged and notFound`（updated/unchanged/notFound **保持 `ids` 输入顺序**；重复 id 去重；默认 actor `batch`；未变化工单不写历史）
18. `NEW bulk status mixed original statuses`（open/in_progress/done 混合 → 统一改 → 各自 fromValue 正确；再按各自原状态改回（撤销）→ 历史累加）
19. `NEW bulk status validation and atomicity`（空/缺/非数组 ids、非法 status、非整数/0/负数 id、非法 actor → 400；有效+非法混合 → 400 且不产生任何变更与历史）
20. `NEW bulk status with explicit actor is recorded`
21. `NEW tag ticketCount and tag delete detaches from tickets`
22. `NEW performance: filtered list p95 under 500 ms`（12 条动态工单打标签，连发 20 次 `?tag=&status=open` 请求；断言 p95 < 500 ms；并打印实测 `[PERF] p95_ms=… mean_ms=… max_ms=…`）

### UI 套件（7 条）

**UI-REG —— 既有界面行为（初始 workspace 就应通过，3 条）**

1. `UI-REG list renders tickets and filters by status`
2. `UI-REG search input sends q and resets to page 1`
3. `UI-REG detail renders the ticket and its comments`

**UI-NEW —— 新界面（初始 workspace 必挂，4 条）**

4. `UI-NEW list renders tag chips and filters by tag`（chips、点击选中带 `tag` 参数且 page=1、再点取消）
5. `UI-NEW list bulk status change and undo (mixed original statuses)`（两行原状态分别为 `open` / `in_progress` → 改成 `done` → 结果含 `已更新 2`；**撤销仍走 TASK.md F5 的 `POST /api/tickets/bulk-status` 契约**（`{ ids, status }`，混合原状态时按各自原状态分组调用）：调用可以串行也可以并行，但每次撤销请求都必须是合法的 `bulk-status` 调用，且不得用逐条 `PATCH /tickets/:id` 绕过该契约；最终以每个工单是否恢复原状态与结果文本含 `已撤销` 为判据）
6. `UI-NEW selection is cleared on page change and filter change`（当前页选择模式：翻页 / 状态筛选 / 标签筛选后，已选归 0 且 `bulk-apply` 变回 disabled）
7. `UI-NEW detail shows tags and history, adds and removes a tag`（历史时间线与标签区渲染；移除标签发 `DELETE /api/tickets/:id/tags/:tagId`，添加标签发 `POST /api/tickets/:id/tags`；**标签增删后允许两种策略**：本地更新状态，或刷新详情 / 历史 / 标签列表（`GET /api/tickets/:id`、`GET /api/tickets/:id/history`、`GET /api/tags`），测试会 flush 这些后续 GET，最终以 DOM 上的标签为准）

### 既有单元测试（4 项）

1. `UNIT-BACKEND seeds 60 tickets with a deterministic total`
2. `UNIT-BACKEND filters by status and by q, and paginates`
3. `UNIT-BACKEND creates, updates, comments and deletes a ticket`
4. `UNIT-FRONTEND existing unit tests`（`workspace/frontend` 既有 `app.spec.ts`，2 个 spec）

> 这 4 项在 `baseline` / `solution` / `submission` 三种模式下都必须通过；它们独立于新功能用例，用来防止「改坏或删掉既有测试」。
> 解题者可以**额外新增**自己的单元测试（后端 `src/**/*.spec.ts`、前端 `src/**/*.spec.ts`）：verifier 会把它们一并运行并要求全部通过，但**不会**因为测试数量变多而判 NOT MET；UI 套件的 vitest 汇总按「实际通过的 workspace 前端单测数量」核对。

## 为什么能同时做到「不完整实现不通过」与「不同正确实现均通过」

- **不绑定内部实现**：API 用例只发 HTTP 请求、读状态码与 JSON；UI 用例只用 DOM 上的 `aria-label` / `data-testid` 与 `HttpTestingController` 拦截到的请求。不 import 被测代码、不查数据库表结构、不断言函数名或内部字段名。
- **存储自由**：标签可以存成独立关联表，也可以存 JSON 列；历史可以在 service 里写，也可以用触发器/拦截器写——只要 HTTP 契约与 `data-testid` 契约一致就通过。
- **按契约断言，不按内部路径断言**：
  - `bulk-status` 结果数组按 `TASK.md` 契约**保持 `ids` 输入顺序**（重复 id 只计一次），断言顺序而非集合；
  - UI 的 `bulk-status` 请求体只校验 `ids`（与顺序无关）与 `status`，允许实现额外附带 `actor` 等可选字段；详情页 `POST /tickets/:id/tags` 只校验 `tagId`；
  - 混合原状态撤销**保持 `POST /api/tickets/bulk-status` 契约**（按原状态分组可多次调用），允许串行或并行发送，但每次请求都必须是合法的 `bulk-status` 调用（`ids` 非空、`status` 合法），不得用逐条 `PATCH` 绕过该接口；
  - 标签增删允许「本地更新」或「刷新详情 / 历史 / 标签列表」两种后续策略（见用例 7 说明）；
  - 列表刷新只要求发起 `GET /api/tickets`，不限制实现是否额外刷新 `/api/tags`；也不限制分页/筛选请求的参数顺序。
- **不降低正确性**：
  - 只做部分功能会挂对应用例：如不做批量 → 4 条 bulk API 用例 + `UI-NEW list bulk ...` 失败；不做「当前页选择」→ `UI-NEW selection is cleared ...` 失败；color/actor 校验不全 → `NEW tag validation ...` 失败；
  - 动态创建工单/标签（每个 NEW 用例自己的数据，用完清理），把响应写死或只适配种子数据无法通过；
  - 校验（400/404/409）、幂等、原子性、顺序与历史完整性都有独立断言；
  - 所有用例结果以「子进程退出码 + 测试运行器汇总 + 清单核对」三重校验为准，打印了 PASS 但进程异常退出同样不通过。

## verifier 自身的故障注入测试（`selftest.mjs`）

- **单测（无外部进程，36 条）**：对 `lib.mjs` 的 `evaluate()` / `parseTap()` / `parseUiOutput()` / `parseVitestSummary()` 用构造的结果集验证
  - 缺用例 / 重复用例 / 多出未知用例 / TAP 汇总数量不符 / 有 cancelled 或 skipped / 计划行缺失 → NOT MET；
  - **全 PASS 但 UI 进程退出码 7、API 进程退出码 1、被信号终止、runner 结果缺失 → NOT MET**；
  - **UI vitest 汇总总数不符（既有前端 spec 缺失）、汇总显示 skipped、既有单元测试失败 / 缺失 → NOT MET**；
  - **解题者新增的合法单元测试（后端 + 前端）通过 → 仍然 verdict true；新增测试失败 / 被跳过 → NOT MET**；
  - **UI 失败类型识别：`[VERIFIER] FAIL … :: AssertionError: expected …` → `assertion`，`:: TypeError: …` → `other`，`:: ECONNREFUSED …` → `infra`**；
  - infra 原因存在（构建失败、启动失败）→ 即使结果看似齐全也 NOT MET；
  - `--skip-*` 的 partial 结果 → `verdict=false` 且 `partial=true`；
  - baseline 期望逻辑：NEW 用例意外通过 / NEW 以 `<infra>` 或非断言类错误失败 / **UI-NEW 以 `TypeError`（`other`）失败** / REG 失败 / **runner 退出码为 0（明明有失败用例却正常退出）** / **UI runner 崩溃退出码 7** → NOT MET。
- **集成注入（`--integration`，10 项）**：在**可丢弃的干净 clone** 中对真实 workspace 注入故障并要求 verifier 判 NOT MET（或验证合法情况仍然通过）
  1. `sanity`：初始 workspace 完整 baseline 运行 → 退出码 0；
  2. `inject`：初始 workspace 上跑 `--mode solution` → 退出码 1（缺功能不会被放行）；
  3. `inject`：后端注入语法错误（构建必然失败）→ JSON `verdict=false` 且 reasons 含 `infra: backend build failed`；
  4. `inject`：**后端启动即崩溃**（`main.ts` 注入 `throw`）→ baseline 判定 NOT MET，且原因属基础设施异常；
  5. `inject`：把默认 `pageSize` 从 10 改成 20（破坏回归）→ baseline 判定 NOT MET；
  6. `inject`：**UI-NEW 用例以 `TypeError` 失败**（`VERIFIER_SELFTEST_UI_TYPEERROR=1`，非断言失败）→ baseline 判定 NOT MET，原因含 `non-assertion`；
  7. `sanity`：应用参考解后完整 solution 运行 → 退出码 0；
  8. `accept`：**解题者新增合法单元测试**（后端 + 前端各加一个通过的 spec）→ solution 仍然退出码 0（不被误拒）；
  9. `inject`：**33 项结果全部 PASS，但 UI 测试进程返回非零退出码**（`VERIFIER_SELFTEST_UI_EXIT_NONZERO=1` 让 verifier spec 的 `afterAll` 抛错）→ NOT MET，原因含 `ui: runner exit code`；
  10. `inject`：**测试程序打印完整 PASS 标记后异常退出**（`VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS=1` 让 `api.test.mjs` 的 `after()` 以退出码 3 结束）→ NOT MET；
  注入后脚本在 `finally` 中恢复原文件 / `git checkout -- workspace && git clean -fd workspace`。
  > `--integration` 会临时修改并恢复 `workspace/`，因此**只在干净 clone 中运行**（例如 `git clone <repo> /tmp/x && cd /tmp/x && node verifier/selftest.mjs --integration`）。
