# VERIFICATION — 真实运行记录（第三轮最终收口复现）

> 说明：以下命令与输出均为**在全新干净 clone 上实际执行**的原始记录（仅去掉终端颜色码，并把本机路径替换为占位符
> `<repo>` = 干净 clone 的本地路径；verifier 不打印数据库临时路径，故记录中不含用户目录）。
>
> - 审查基线（第三轮指令给出的基线）：`b68a882375bb045e7e9e6073fe644dccf7df90dc`
> - 本轮被验证的提交（HEAD）：`49cdcbc08d44d77e15cff5dc719cbabc5d887fa9`
> - 干净 clone 来源：`git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git`
> - 环境：Windows 11 家庭中文版（NT 10.0.26300，x64）；**Node.js v24.24.0**；**npm 11.21.3**；git 2.53.0.windows.2

## 0. 环境版本与干净 clone

```
$ node -v && npm -v && git --version
v24.24.0
11.21.3
git version 2.53.0.windows.2

$ git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git <repo>
$ cd <repo> && git checkout 49cdcbc && git log --oneline -3
49cdcbc fix(verifier): external-review round 3 (final) - child-process exit codes/signals, TAP plan+summary, vitest summary, existing unit tests, strict baseline failure kinds, contract-order assertions, selftest injections
b68a882 docs(verification): clean-clone npm ci + full baseline/solution runs, selftest, perf numbers (paths sanitized)
91b0302 fix: external-review round 2 - fail-closed verifier (manifest+selftest), current-page selection, strict color/actor validation, dynamic tests + docs

$ git status --short
（空：初始 workspace 干净）
```

**Node.js 24.x 版本说明**

- 本轮使用 **v24.24.0**（`tools/node24/node-v24.24.0-win-x64`，下载自 nodejs.org 官方 Windows x64 包）。
  上一轮用本机 v24.14.1 时 `npm ci` 会对 dev 工具链打印 `EBADENGINE`（`@nestjs/schematics`、`@angular-devkit/*` 声明
  `^22.22.3 || ^24.15.0 || >=26`）；换成 v24.24.0 后 **`npm ci` 输出中已无任何 `EBADENGINE` 警告**。
- `workspace/backend/package.json` 与 `workspace/frontend/package.json` 的 `engines` 仍为 `^22.12.0 || >=24.0.0`
  （运行期依赖下限：`better-sqlite3@13.2.0` 需 Node ≥22，Angular CLI 21 需 `^20.19 || ^22.12 || >=24`）。

## 1. 干净工作区依赖安装（`npm ci`）

```
$ cd <repo>/workspace/backend && npm ci            # exit 0
added 280 packages in 47s

$ cd <repo>/workspace/frontend && npm ci           # exit 0
added 469 packages in 15s
```

（两条 `npm ci` 均只输出 `npm warn install-scripts ... not yet covered by allowScripts` 之类提示，无 `EBADENGINE`、无错误；版本由 `package-lock.json` 锁定。）

```
$ cd <repo>/workspace/backend && npm ls --depth=0
ticket-board-backend@1.0.0
+-- @nestjs/cli@12.1.0
+-- @nestjs/common@12.0.1
+-- @nestjs/core@12.0.1
+-- @nestjs/platform-express@12.0.1
+-- @nestjs/schematics@12.0.1
+-- @nestjs/testing@12.0.1
+-- @types/better-sqlite3@7.6.13
+-- @types/express@5.0.3
+-- @types/node@24.5.2
+-- @types/supertest@6.0.3
+-- better-sqlite3@13.2.0
+-- reflect-metadata@0.2.2
+-- rxjs@7.8.2
+-- supertest@7.1.4
+-- typescript@6.0.2
+-- vite@8.0.0
`-- vitest@5.1.2

$ cd <repo>/workspace/frontend && npm ls --depth=0
frontend@0.0.0
+-- @angular/build@21.2.34
+-- @angular/cli@21.2.34
+-- @angular/common@21.2.28
+-- @angular/compiler-cli@21.2.28
+-- @angular/compiler@21.2.28
+-- @angular/core@21.2.28
+-- @angular/forms@21.2.28
+-- @angular/platform-browser@21.2.28
+-- @angular/router@21.2.28
+-- jsdom@28.1.0
+-- prettier@3.10.3
+-- rxjs@7.8.2
+-- tslib@2.9.1
+-- typescript@5.9.3
`-- vitest@4.1.12
```

## 2. 既有单元测试（初始 workspace，手工独立执行）

```
$ cd <repo>/workspace/backend && npm test        # exit 0
 RUN  v5.1.2 <repo>/workspace/backend
 ✓ src/tickets/tickets.service.spec.ts (3 tests) 10ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  242ms
```

```
$ cd <repo>/workspace/frontend && npx ng test --watch=false   # exit 0
 RUN  v4.1.12 <repo>/workspace/frontend
 ✓  frontend  src/app/app.spec.ts (2 tests) 32ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  780ms
```

## 3. verifier：初始 workspace（`--mode baseline`，完整运行）

```
$ node verifier\run.mjs --mode baseline --target workspace
verifier: mode=baseline target=<repo>\workspace
== existing workspace unit tests (backend vitest + frontend ng test)
== build backend
== start backend on 127.0.0.1:54252 (fresh sqlite db)
== run API suite (node:test, black-box HTTP)
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
  [PASS] (unit) UNIT-BACKEND seeds 60 tickets with a deterministic total
  [PASS] (unit) UNIT-BACKEND filters by status and by q, and paginates
  [PASS] (unit) UNIT-BACKEND creates, updates, comments and deletes a ticket
  [PASS] (unit) UNIT-FRONTEND existing unit tests
  [PASS] (reg) REG health endpoint
  [PASS] (reg) REG list tickets default paging
  [PASS] (reg) REG filters and paging
  [PASS] (reg) REG invalid queries return 400
  [PASS] (reg) REG unknown ticket returns 404
  [PASS] (reg) REG ticket create / read / patch / delete
  [PASS] (reg) REG comments add and list
  [FAIL] (new) NEW tags CRUD  <assertion>
  [FAIL] (new) NEW tag validation rejects invalid name color and actor  <assertion>
  [FAIL] (new) NEW tags attach and detach on a ticket  <assertion>
  [FAIL] (new) NEW tag filter combined with q and status  <assertion>
  [FAIL] (new) NEW tag filter pagination and total  <assertion>
  [FAIL] (new) NEW list order and tags order  <assertion>
  [FAIL] (new) NEW history on status change via PATCH  <assertion>
  [FAIL] (new) NEW history on tag add and remove, newest first  <assertion>
  [FAIL] (new) NEW history idempotency  <assertion>
  [FAIL] (new) NEW bulk status happy path with unchanged and notFound  <assertion>
  [FAIL] (new) NEW bulk status mixed original statuses  <assertion>
  [FAIL] (new) NEW bulk status validation and atomicity  <assertion>
  [FAIL] (new) NEW bulk status with explicit actor is recorded  <assertion>
  [FAIL] (new) NEW tag ticketCount and tag delete detaches from tickets  <assertion>
  [FAIL] (new) NEW performance: filtered list p95 under 500 ms  <assertion>
  [PASS] (reg) UI-REG list renders tickets and filters by status
  [PASS] (reg) UI-REG search input sends q and resets to page 1
  [PASS] (reg) UI-REG detail renders the ticket and its comments
  [FAIL] (new) UI-NEW list renders tag chips and filters by tag  <assertion>
  [FAIL] (new) UI-NEW list bulk status change and undo (mixed original statuses)  <assertion>
  [FAIL] (new) UI-NEW selection is cleared on page change and filter change  <assertion>
  [FAIL] (new) UI-NEW detail shows tags and history, adds and removes a tag  <assertion>

REG: 10/10 pass | NEW: 0/19 pass | UNIT: 4/4 pass | total 33
runners: api=1 ui=1

VERDICT: OK — baseline expectation met (33 checks)
exit=0
```

要点：baseline 下 **NEW 19 条全部以 `<assertion>` 失败**（无 `<infra>`、无其它非断言类失败）；两个测试子进程退出码为
`api=1 ui=1`（有失败用例时的正常退出码）；既有单元测试 4/4 通过。

## 4. 应用参考解

```
$ node reference-solution\apply.mjs --target workspace      # exit 0
applied <repo>\reference-solution\patches\backend.patch
applied <repo>\reference-solution\patches\frontend.patch
reference solution applied to <repo>\workspace

$ git status --short
 M workspace/backend/src/db/schema.ts
 M workspace/backend/src/tickets/tickets.controller.ts
 M workspace/backend/src/tickets/tickets.module.ts
 M workspace/backend/src/tickets/tickets.service.ts
 M workspace/backend/src/tickets/tickets.types.ts
 M workspace/frontend/src/app/api.service.ts
 M workspace/frontend/src/app/models.ts
 M workspace/frontend/src/app/ticket-detail/ticket-detail.ts
 M workspace/frontend/src/app/ticket-list/ticket-list.ts
?? workspace/backend/src/tickets/tags.controller.ts
 9 files changed, 751 insertions(+), 46 deletions(-)
```

## 5. verifier：参考解（`--mode solution`，完整运行）

```
$ node verifier\run.mjs --mode solution --target workspace
verifier: mode=solution target=<repo>\workspace
== existing workspace unit tests (backend vitest + frontend ng test)
== build backend
== start backend on 127.0.0.1:58441 (fresh sqlite db)
== run API suite (node:test, black-box HTTP)
  [PERF] filtered-list p95_ms=0.70 mean_ms=0.53 max_ms=0.74 n=20
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
  [PASS] (unit) UNIT-BACKEND seeds 60 tickets with a deterministic total
  [PASS] (unit) UNIT-BACKEND filters by status and by q, and paginates
  [PASS] (unit) UNIT-BACKEND creates, updates, comments and deletes a ticket
  [PASS] (unit) UNIT-FRONTEND existing unit tests
  [PASS] (reg) REG health endpoint
  [PASS] (reg) REG list tickets default paging
  [PASS] (reg) REG filters and paging
  [PASS] (reg) REG invalid queries return 400
  [PASS] (reg) REG unknown ticket returns 404
  [PASS] (reg) REG ticket create / read / patch / delete
  [PASS] (reg) REG comments add and list
  [PASS] (new) NEW tags CRUD
  [PASS] (new) NEW tag validation rejects invalid name color and actor
  [PASS] (new) NEW tags attach and detach on a ticket
  [PASS] (new) NEW tag filter combined with q and status
  [PASS] (new) NEW tag filter pagination and total
  [PASS] (new) NEW list order and tags order
  [PASS] (new) NEW history on status change via PATCH
  [PASS] (new) NEW history on tag add and remove, newest first
  [PASS] (new) NEW history idempotency
  [PASS] (new) NEW bulk status happy path with unchanged and notFound
  [PASS] (new) NEW bulk status mixed original statuses
  [PASS] (new) NEW bulk status validation and atomicity
  [PASS] (new) NEW bulk status with explicit actor is recorded
  [PASS] (new) NEW tag ticketCount and tag delete detaches from tickets
  [PASS] (new) NEW performance: filtered list p95 under 500 ms
  [PASS] (reg) UI-REG list renders tickets and filters by status
  [PASS] (reg) UI-REG search input sends q and resets to page 1
  [PASS] (reg) UI-REG detail renders the ticket and its comments
  [PASS] (new) UI-NEW list renders tag chips and filters by tag
  [PASS] (new) UI-NEW list bulk status change and undo (mixed original statuses)
  [PASS] (new) UI-NEW selection is cleared on page change and filter change
  [PASS] (new) UI-NEW detail shows tags and history, adds and removes a tag

REG: 10/10 pass | NEW: 19/19 pass | UNIT: 4/4 pass | total 33
runners: api=0 ui=0

VERDICT: OK — solution expectation met (33 checks)
exit=0
```

（本次运行的 `[PERF]` 实测值：`p95_ms=0.70 mean_ms=0.53 max_ms=0.74 n=20`，阈值 p95 < 500 ms。）

## 6. 恢复初始 workspace 并确认干净

```
$ git checkout -- workspace && git clean -fd workspace     # exit 0
Removing workspace/backend/src/tickets/tags.controller.ts

$ git status --short
（空）
```

## 7. verifier 自检：判定逻辑单测 + 真实故障注入

### 7.1 判定逻辑单测（`node verifier/selftest.mjs`，29 条）

```
$ node verifier\selftest.mjs            # exit 0
== unit: verdict logic (evaluate)
  [OK]   solution: everything passes -> verdict true
  [OK]   solution: one NEW test fails -> verdict false
  [OK]   solution: one REG test fails -> verdict false
  [OK]   missing test -> verdict false (reports missing name)
  [OK]   duplicate test -> verdict false
  [OK]   unexpected extra test -> verdict false
  [OK]   infrastructure failure (build/start) -> verdict false even if tests look fine
  [OK]   infrastructure failure -> baseline also false
  [OK]   TAP cancelled/skipped > 0 -> verdict false
  [OK]   TAP summary count mismatch -> verdict false
  [OK]   TAP summary pass/fail inconsistency -> verdict false
  [OK]   TAP plan line missing -> verdict false
  [OK]   solution: all tests PASS but UI runner exit code 7 -> verdict false
  [OK]   solution: all tests PASS but API runner exit code 1 -> verdict false
  [OK]   solution: all tests PASS but runner was killed by a signal -> verdict false
  [OK]   solution: runner result missing -> verdict false
  [OK]   solution: UI vitest summary total mismatch (existing frontend tests missing) -> verdict false
  [OK]   solution: UI vitest summary shows skipped tests -> verdict false
  [OK]   solution: workspace unit test failed -> verdict false
  [OK]   solution: workspace unit test missing -> verdict false
  [OK]   solution: unit results missing -> verdict false
  [OK]   partial run (--skip-ui) -> verdict false + partial true
  [OK]   baseline: REG pass & NEW fail with assertions -> verdict true
  [OK]   baseline: a NEW test passes -> verdict false
  [OK]   baseline: NEW fail with an infrastructure-type error -> verdict false
  [OK]   baseline: NEW fail with a non-assertion (runner/other) error -> verdict false
  [OK]   baseline: a REG test fails -> verdict false
  [OK]   baseline: runner exit code 0 (tests reported failures but process exited 0) -> verdict false
  [OK]   baseline: UI runner crashed (exit code 7) -> verdict false

selftest: ALL OK (unit only)
```

### 7.2 真实故障注入（`node verifier/selftest.mjs --integration`，8 项注入全部被拒绝）

```
$ node verifier\selftest.mjs --integration      # exit 0
（29 条单测同上，略）

== integration: fault injections against workspace
  [OK]   sanity: baseline (full) passes with exit code 0
  [OK]   inject: solution mode on the unpatched workspace -> NOT MET (exit 1)
  [OK]   inject: backend build broken -> NOT MET with an infra reason
  [OK]   inject: backend crashes on start -> baseline NOT MET (infra anomaly)
  [OK]   inject: regression broken (default pageSize 10 -> 20) -> baseline NOT MET
  [OK]   sanity: reference solution (full) passes with exit code 0
  [OK]   inject: all 33 results PASS but UI runner exits non-zero -> NOT MET
  [OK]   inject: test program prints every PASS mark then exits abnormally -> NOT MET

selftest: ALL OK (unit + integration)
```

本轮指令要求的三类新增故障注入的对应关系（注入手段与判定依据）：

| 指令要求的注入 | 注入手段 | 期望判定 | 结果 |
|---|---|---|---|
| 全部 33 项结果显示通过，但 UI 测试进程返回非零退出码 | `VERIFIER_SELFTEST_UI_EXIT_NONZERO=1`：verifier UI spec 的 `afterAll` 在所有 `[VERIFIER] PASS` 行打印完成后抛错 → `ng test` 退出码 1 | NOT MET，原因含 `ui: runner exit code 1 (expected 0 in solution mode)` | ✅ 被拒绝（`inject: all 33 results PASS but UI runner exits non-zero -> NOT MET`） |
| 测试程序输出完整通过标记后异常退出 | `VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS=1`：`api.test.mjs` 的 `after()` 在全部 TAP 用例输出后 `process.exit(3)` | NOT MET，原因含 `api: runner exit code 3` / 汇总与 plan 不一致 | ✅ 被拒绝（`inject: test program prints every PASS mark then exits abnormally -> NOT MET`） |
| baseline 出现非预期的基础设施异常 | ① `main.ts` 注入 `throw new Error('selftest: crash on start')`（启动即崩溃）；② 后端注入语法错误（构建失败） | baseline NOT MET，原因属基础设施异常（`infra: backend process exited during start-up ...` / `infra: backend build failed`） | ✅ 被拒绝（`inject: backend crashes on start -> baseline NOT MET (infra anomaly)`、`inject: backend build broken -> NOT MET with an infra reason`） |

此外，注入 ①（`backend crashes on start`）在 baseline 模式下不被归类为“预期的新功能断言失败”，原因列表里明确是基础设施异常；
`evaluate()` 对 baseline 的 NEW 用例还额外拒绝 `other`（非断言、非 infra 的第三类）失败。

## 8. 汇总（命令 / 退出码 / 检查项数量 / 判定）

| 步骤（均在干净 clone `49cdcbc` 上执行） | 退出码 | 检查项（通过/总数） | 判定 |
|---|---:|---:|---|
| `npm ci`（backend） | 0 | — | added 280 packages |
| `npm ci`（frontend） | 0 | — | added 469 packages |
| `backend: npm test` | 0 | 3/3 | pass |
| `frontend: npx ng test --watch=false` | 0 | 2/2 | pass |
| `verifier --mode baseline` | 0 | REG 10/10、NEW 0/19、UNIT 4/4（总 33） | VERDICT: OK（`runners: api=1 ui=1`） |
| `reference-solution/apply.mjs` | 0 | — | 两个补丁应用成功（9 files, +751/-46） |
| `verifier --mode solution` | 0 | REG 10/10、NEW 19/19、UNIT 4/4（总 33） | VERDICT: OK（`runners: api=0 ui=0`） |
| `git checkout -- workspace && git clean -fd workspace` | 0 | — | 回到初始 workspace，`git status` 干净 |
| `verifier/selftest.mjs` | 0 | 29 条判定逻辑单测 | selftest: ALL OK (unit only) |
| `verifier/selftest.mjs --integration` | 0 | 29 条单测 + 8 项真实故障注入 | selftest: ALL OK (unit + integration) |
| `git rev-parse HEAD` / `git status --short` | 0 | — | `49cdcbc08d44d77e15cff5dc719cbabc5d887fa9`，工作区干净 |

### 检查项分布（33 项，见 `verifier/manifest.json`）

| 套件 | REG | NEW | 小计 |
|---|---:|---:|---:|
| API（`verifier/api.test.mjs`） | 7 | 15 | 22 |
| UI（`verifier/ui/verifier.spec.ts`） | 3 | 4 | 7 |
| 既有单元测试（后端 3 + 前端 1 组/2 spec） | — | — | 4 |
| 合计 | 10 | 19 | **33** |

## 9. 与第二轮记录（`b68a882`）的差异

- **P0 判定加固**：`verifier/lib.mjs` 增加 `checkRunner()`——API / UI 子进程的退出码、信号终止、启动失败纳入最终判定
  （`baseline` 期望 1，`solution`/`submission` 期望 0）；TAP 增加计划行 `1..N` 与 `# tests/# pass/# fail/# cancelled/# skipped/# todo`
  与解析结果、manifest 的双向核对；UI 增加 vitest 汇总行 `Tests N passed (N)` 与「verifier UI 结果 + 既有前端 2 个 spec」的核对；
  baseline 的 NEW 用例只接受 `<assertion>` 失败（`<infra>` 与其它非断言类错误一律拒绝）。
- **既有单元测试独立验收**：`run.mjs` 新增 `runUnitSuite()`（后端 `vitest run --reporter=json`、前端 `ng test` 仅跑既有 spec），
  4 项进入 `manifest.json`，任何失败/缺失/被跳过/运行器非零退出都判 NOT MET；输出增加 `UNIT: 4/4 pass` 与 `runners: api=… ui=…` 行。
- **新增 3 类真实故障注入**（见 7.2 表格）：全 PASS 但 UI 进程非零退出、输出完整通过标记后异常退出、baseline 非预期基础设施异常；
  自检由 15 条单测 + 4 项注入扩到 **29 条单测 + 8 项注入**。
- **P1 去约束**：UI 混合原状态撤销改为「按最终恢复状态判定」（允许串行/并行、`bulk-status` 或逐条 `PATCH`）；
  详情页标签增删允许「本地更新」或「刷新详情/历史/标签列表」两种后续策略；`TASK.md` 恢复「批量结果数组保持输入顺序」契约并
  在 `NEW bulk status happy path with unchanged and notFound` / `NEW bulk status mixed original statuses` 中加 `deepEqual` 顺序断言；
  `TASK.md` 增加「初始状态说明」段落，明确初始 workspace 不含 F1–F5 任何实现。
- 用例数量 29 → **33**（新增 4 项既有单元测试），检查项口径、`verifier/README.md` 与 `README.md` 同步更新。
- 本轮只在 `b68a882` 之上追加常规 commit（`49cdcbc` + 本文档所在 commit），未改写任何历史、未 force push。
