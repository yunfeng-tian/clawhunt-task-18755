# 审查整改清单（RECTIFICATION）— 第二轮 + 第三轮最终收口

- 第三轮审查基线：`b68a882375bb045e7e9e6073fe644dccf7df90dc`（第二轮整改后的 HEAD）
- 第三轮被验证提交：`49cdcbc08d44d77e15cff5dc719cbabc5d887fa9`（+ 本文件 / `VERIFICATION.md` 所在的文档 commit）
- 首次交付基线：`d76d6af803064c68f6a15cfaaf5d0ae51c392021`
- 范围：仅解决剩余验收风险；**未增加业务功能、未重构架构、未引入外部服务、未 force push、未删除首次交付记录、未重新提交 ClawHunt 平台订单**
- `workspace/` 始终保持初始解题状态（第三轮未改动 `workspace/` 任何文件；参考解只存在于 `reference-solution/patches/`）

---

# 第三轮：最终收口整改（P0 + P1）

## P0-1 / P0-2 子进程退出码、异常终止、运行器错误纳入判定

| 要求 | 整改 | 位置 |
|---|---|---|
| API、UI 子进程的退出码、异常终止、运行器错误必须纳入最终验收判定 | 新增 `checkRunner()`：每个子进程都有 `runner: { exitCode, signal, error }`；`error`（启动失败）、`signal`（被信号终止）、退出码不等于期望值都会写入 reasons 并导致 NOT MET | `verifier/lib.mjs` `evaluate()` / `checkRunner()`；`verifier/run.mjs`（`runApiSuite` / `runUiSuite` 返回 `runner`） |
| solution/submission 模式下，即使所有预定测试打印 PASS，只要进程异常退出或退出码非零，必须 NOT MET | `checkRunner()` 在 `baseline` 期望退出码 **1**（有失败用例时的正常退出码），在 `solution`/`submission` 期望 **0**；与用例 PASS/FAIL 结果无关 | `verifier/lib.mjs` |
| baseline 区分断言失败、基础设施异常、测试运行器异常，不得统一归类为断言失败 | `parseTap()` 仍按 `ERR_ASSERTION` / `AssertionError` → `assertion`，连接类错误 → `infra`，其余 → `other`；`evaluate()` 在 baseline 下要求 NEW/UI-NEW 必须 `<assertion>` 失败：`<infra>`（基础设施异常）与 `other`（运行器/其它异常）都判 NOT MET，并给出不同措辞的 reason；baseline 模式下 runner 退出码非 1（例如被信号杀死、崩溃 7、或有失败却退出 0）同样 NOT MET | `verifier/lib.mjs` `parseTap()` / `evaluate()` |

## P0-3 / P0-4 严格核对测试汇总、清单、通过/失败/跳过/取消数量与运行器最终结果

| 要求 | 整改 | 位置 |
|---|---|---|
| 严格核对测试清单 | `manifest.json`（`verifier-manifest-v3`）给出全部检查项名称与分组；`checkSuite()` 逐条核对缺失 / 重复 / 多出未知用例 / 数量不符 / 被 skip | `verifier/manifest.json`、`verifier/lib.mjs` |
| 严格核对测试汇总 | API TAP：必须存在计划行 `1..N`（且 `N === 解析出的用例数`）、`# tests` / `# pass` / `# fail` / `# cancelled` / `# skipped` / `# todo`；`tests`/`pass`/`fail` 必须与解析结果一一相等，`cancelled`/`skipped`/`todo` 必须为 0，`tests` 还必须等于 manifest 的用例总数 | `verifier/lib.mjs` `parseTap()` / `evaluate()` |
| 严格核对 UI 运行器最终结果 | `parseVitestSummary()` 解析 `ng test` 的 `Tests  N passed (N)`；要求 `total === verifier UI 用例数(7) + 既有前端 spec(2)`、`passed === UI 通过数 + 2`、`failed === UI 失败数`、`skipped`/`todo` 为 0；汇总行缺失同样 NOT MET | `verifier/lib.mjs` / `verifier/run.mjs` |

## P0-5 既有单元测试的独立验收

- `run.mjs` 新增 `runUnitSuite()`：后端 `npx vitest run --reporter=json --outputFile=…`（3 条用例逐个进入结果，任一失败/跳过/todo 或 JSON 缺失或运行器退出码非 0 → 判 NOT MET）；前端在 verifier spec 复制进去**之前**跑 `npx ng test --watch=false`，要求 `Tests 2 passed (2)` 且退出码 0；
- 4 项进入 `manifest.json` 的 `unit` 段（3 条后端用例名 + `UNIT-FRONTEND existing unit tests`，`frontendCount: 2`），在 baseline / solution / submission 三种模式下都必须通过；
- 输出新增 `UNIT: 4/4 pass` 与 `runners: api=… ui=…` 两行，JSON 增加 `unit`、`runners`、`tapSummary`、`uiSummary` 字段。

## P0-6 新增 3 类真实故障注入（全部被拒绝）

| 指令要求的注入 | 实现 | 结果 |
|---|---|---|
| 全部 33 项结果显示通过，但 UI 测试进程返回非零退出码 | `verifier/ui/verifier.spec.ts` 的 `afterAll` 钩子读取 `VERIFIER_SELFTEST_UI_EXIT_NONZERO=1` 后抛错（全部 `[VERIFIER] PASS` 行已经打印完） | 「inject: all 33 results PASS but UI runner exits non-zero -> NOT MET」（reason 含 `ui: runner exit code 1`） |
| 测试程序输出完整通过标记后异常退出 | `verifier/api.test.mjs` 的 `after()` 钩子读取 `VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS=1` 后 `process.exit(3)`（TAP 已输出全部用例） | 「inject: test program prints every PASS mark then exits abnormally -> NOT MET」 |
| baseline 出现非预期的基础设施异常 | ① `main.ts` 注入 `throw new Error('selftest: crash on start')`（启动即崩溃，baseline `--skip-ui` 运行）；② 后端注入语法错误使构建失败 | 「inject: backend crashes on start -> baseline NOT MET (infra anomaly)」「inject: backend build broken -> NOT MET with an infra reason」 |

自检规模从「15 条判定逻辑单测 + 4 项注入」扩到 **29 条单测 + 8 项注入**（`node verifier/selftest.mjs --integration` 全部 `[OK]`，退出码 0）。

## P1-1 混合原始状态撤销：以最终恢复状态为判据

`verifier/ui/verifier.spec.ts` 用 `drainTicketMutations()` 取代「必须恰好 2 条 `bulk-status` 请求」的断言：循环匹配
`POST /api/tickets/bulk-status` **或** `PATCH /api/tickets/:id`，串行（一轮一条）或并行（一轮多条）都接受，把每条请求应用到
测试内的服务端状态模型；最终只断言「每个工单恢复到各自原状态」以及结果文本含 `已撤销`，并要求至少发出过一条状态变更请求。

## P1-2 标签增删：允许本地更新或刷新策略

`drainDetailFollowUps()` 在 `DELETE` / `POST /tickets/:id/tags` 之后 flush 任意后续 GET（`GET /api/tickets/:id`、`GET /api/tickets/:id/history`、`GET /api/tags`），
不要求实现走哪条内部路径；最终以 DOM 上受影响的标签是否出现/消失为准。同时把 HTTP 响应改为「每次返回全新 JSON 对象」（`json()` 深拷贝），
与真实后端行为一致（避免测试复用同一个可变对象造成组件信号不可见更新的假象）。

## P1-3 恢复「批量结果数组保持输入顺序」契约 + 断言

- `TASK.md`：`ids` 中重复的 id 只计一次；各结果数组 **保持输入顺序**（按 `ids` 的出现顺序，重复 id 只计一次），不得重复、不得遗漏；
- `verifier/api.test.mjs`：`NEW bulk status happy path with unchanged and notFound` 与 `NEW bulk status mixed original statuses` 均用 `assert.deepEqual(updated, [按输入顺序的 id])` 断言顺序；
- `verifier/README.md` 中「顺序不限」的旧表述同步改为「保持输入顺序」。

## P1-4 明确初始 workspace 不含新功能

`TASK.md` 新增「初始状态说明（重要）」：`workspace/` 只包含既有功能（工单 CRUD、评论、搜索、状态筛选、分页），**不含** F1–F5 的任何实现（没有 `/api/tags`、`/api/tickets/bulk-status`、`/api/tickets/:id/history`，没有 `tags`/`history` 字段与对应界面）；初始状态下 REG/UI-REG 全过、NEW/UI-NEW 全挂，只有应用 `reference-solution/` 后新增功能用例才全部通过。

## 第三轮最终复现（详见 `VERIFICATION.md`）

- Node.js **v24.24.0**（npm 11.21.3）：`npm ci` 无 `EBADENGINE`；后端 `added 280 packages`、前端 `added 469 packages`；
- 干净 clone（`49cdcbc`）→ `npm ci` → 既有单元测试（后端 3/3、前端 2/2）→ `--mode baseline`（REG 10/10、NEW 0/19 全为 `<assertion>`、UNIT 4/4，`runners: api=1 ui=1`，退出码 0）→ `apply.mjs`（9 files, +751/-46）→ `--mode solution`（33/33，`runners: api=0 ui=0`，退出码 0，`[PERF] p95_ms=0.70`）→ `git checkout/clean` 恢复初始 workspace → `selftest.mjs`（29 单测）→ `selftest.mjs --integration`（29 单测 + 8 注入，全部 `[OK]`，退出码 0）→ `git status` 干净；
- `VERIFICATION.md` 已替换为本轮真实命令、输出、退出码、提交号与 Node 版本。

## 交付红线核对

| 红线 | 状态 |
|---|---|
| 不增加业务功能 | ✅ 第三轮未改 `workspace/` 与 `reference-solution/`，仅改 verifier、TASK.md 契约措辞与文档 |
| 不重构前后端架构 | ✅ 同上 |
| 不增加外部运行服务 | ✅ 仍然只有本地 SQLite 文件，无任何外部服务 |
| 不 force push、不删除首次交付记录 | ✅ `b68a882..49cdcbc` 普通推送，历史完整保留 |
| 完成 GitHub 提交后申请最后一次外部复核 | ✅ 提交完成后输出申请（不调用平台写接口） |
| 未经负责人确认不自动重新提交 ClawHunt 订单 | ✅ 本轮只推 GitHub 仓库 |

---

# 第二轮审查整改清单（历史记录，保持原文）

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

- `bulk-status` 的 `updated`/`unchanged`/`notFound` 改为**集合比较（顺序不限）**，`TASK.md` 同步写明「顺序不限，不得重复、不得遗漏」；（**第三轮已按审查意见恢复为「保持输入顺序」并加断言，见第三轮 P1-3**）
- UI `bulk-status` 请求体只校验 `ids`（顺序无关）与 `status`，**允许实现附带 `actor` 等可选字段**；
- UI `POST /tickets/:id/tags` 只校验 `tagId`（不限制额外字段）；列表刷新只要求发出 `GET /api/tickets`（不限制是否额外刷新 `/api/tags`）；
- 未降低正确性：校验/幂等/原子性/顺序/历史完整性断言保留并加强。

### 6. 使用动态创建的工单与标签加强关键测试

- 全部 15 条 NEW API 用例均通过 `POST /api/tickets`、`POST /api/tags` 现场创建数据并在结束时清理（不再引用固定种子 id 的状态期望）；
- 种子数据只用于 REG 的默认分页/筛选基线（`total=60`、`status=open → 20` 等初始契约）。

## 第三批：重新验证与归档

### 7. 干净工作区 `npm ci` 与依赖/Node 兼容性

- 从 GitHub 重新 clone 到干净目录 → 后端/前端分别 `npm ci` → 成功；`package-lock.json` 锁定版本生效；
- Node 兼容性：`better-sqlite3@13.2.0` 要求 `>=22`，Angular CLI 21 要求 `^20.19 || ^22.12 || >=24` → 交集 `^22.12.0 || >=24.0.0`，已在两个 `package.json` 的 `engines` 中声明（第二轮实测 Node v24.14.1；**第三轮改用 v24.24.0**）。

### 8. 完整复核

- 初始 workspace：`npm test`（后端 3 passed）、`ng test`（前端 2 passed）、`nest build`、`ng build`、verifier `--mode baseline`（REG 10/10，NEW 0/19，退出码 0）；
- 参考解：`apply.mjs` → verifier `--mode solution`（29/29，退出码 0），后端/前端既有测试仍通过；
- `selftest.mjs --integration` 全部通过；
- 全部命令、退出码、测试数量、实际性能数值（p95）与原始输出记录在 `VERIFICATION.md`（个人路径已替换为 `<repo>` 等占位符）。

### 9. 文档一致

- 同步校对 `TASK.md`、`README.md`、`verifier/README.md`、`reference-solution/README.md`、`workspace/README.md`、`sources.md`：命令、用例数量（第二轮为 29，**第三轮为 33 = 22 API + 7 UI + 4 既有单元测试**）、退出码（0/1/2/3）、Node engines、`apply.mjs` 与手工 `git apply` 命令保持一致。

## 交付限制核对

| 限制 | 状态 |
|---|---|
| 保持 workspace 为初始解题状态 | ✅ 提交后 `workspace/` 即初始状态（无 tags/bulk-status/history 实现；`git status` 干净） |
| 不增加 Docker、PostgreSQL 或其他外部服务 | ✅ 仍然只有 SQLite 本地文件 |
| 不修改原始订单约定的业务范围 | ✅ 仅按要求增加校验与测试/文档，题目范围不变 |
| 保留已提交版本及 Git 历史，不 force push | ✅ 在 `d76d6af` 之上追加常规 commit，`git push` 普通推送 |
| 外部审查通过前不自动撤回订单或重新提交平台交付 | ✅ 仅提交 GitHub 仓库，未调用平台任何写接口 |
