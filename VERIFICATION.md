# VERIFICATION — 真实运行记录（最终封板复现）

> 说明：以下命令与输出均为**在全新干净 clone 上实际执行**的原始记录（仅去掉终端颜色码，并把本机路径替换为占位符
> `<repo>` = 干净 clone 的本地路径；verifier 不打印数据库临时路径，故记录中不含用户目录）。
>
> - 外部审查基线（封板指令给出）：`20843e3a2fdb8a6e6095c5e3e326e09b2daec2a3`
> - 本轮被验证的提交：`d7acf2e325b080d5b39e539e737a0da6f0bf0e6e`
> - 提交说明：`d7acf2e` 之后只有**文档 commit**（更新 `VERIFICATION.md`、`RECTIFICATION.md`，新增 `REVIEW_CHECKLIST.md`），
>   未改动 `workspace/`、`reference-solution/`、`verifier/` 的任何可执行文件、补丁或 `manifest.json`；因此本文档记录的实际运行结果对最终 HEAD 同样成立。
> - 干净 clone 来源：`git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git`（克隆到一次性目录 `<repo>`，跑完即删）
> - 环境：Windows 11 家庭中文版（NT 10.0.26300，x64）；**Node.js v24.24.0**；**npm 11.21.3**；git 2.53.0.windows.2
> - 集成故障注入（`selftest.mjs --integration`）**只在可丢弃的干净 clone 中运行**，不会影响任何本地工作成果

## 0. 环境版本与干净 clone

```
$ node -v && npm -v && git --version
v24.24.0
11.21.3
git version 2.53.0.windows.2

$ git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git <repo>
$ cd <repo> && git checkout d7acf2e && git log --oneline -3
d7acf2e fix(verifier): final seal - allow solver-added unit tests (exact shipped-test list kept, UI summary uses actual passing count), real UI failure-kind parsing (assertion/infra/other), keep bulk-status undo contract (serial or parallel), unify TASK.md acceptance wording
20843e3 docs(verification): round 3 final - Node 24.24.0 clean-clone npm ci, baseline/solution (33 checks, runners api/ui), selftest 29 unit + 8 fault injections, RECTIFICATION + README alignment
49cdcbc fix(verifier): external-review round 3 (final) - child-process exit codes/signals, TAP plan+summary, vitest summary, existing unit tests, strict baseline failure kinds, contract-order assertions, selftest injections

$ git status --short
（空：初始 workspace 干净）
```

## 1. 干净工作区依赖安装（`npm ci`）

```
$ cd <repo>/workspace/backend && npm ci            # exit 0
added 280 packages in 9s

$ cd <repo>/workspace/frontend && npm ci           # exit 0
added 469 packages in 16s
```

（无 `EBADENGINE`；版本由 `package-lock.json` 锁定；Node v24.24.0 满足 dev 工具链的 `^24.15.0` 要求。）

## 2. 既有单元测试（初始 workspace，手工独立执行）

```
$ cd <repo>/workspace/backend && npm test        # exit 0
 RUN  v5.1.2 <repo>/workspace/backend
 ✓ src/tickets/tickets.service.spec.ts (3 tests) 10ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  239ms
```

```
$ cd <repo>/workspace/frontend && npx ng test --watch=false   # exit 0
 RUN  v4.1.12 <repo>/workspace/frontend
 ✓  frontend  src/app/app.spec.ts (2 tests) 32ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  745ms
```

## 3. verifier：初始 workspace（`--mode baseline`，完整运行）

```
$ node verifier\run.mjs --mode baseline --target workspace
verifier: mode=baseline target=<repo>\workspace
== existing workspace unit tests (backend vitest + frontend ng test)
== build backend
== start backend on 127.0.0.1:65501 (fresh sqlite db)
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

要点：baseline 下 19 条 NEW/UI-NEW **全部以 `<assertion>` 失败**——UI 侧的 `<assertion>` 现在来自真实的
`[VERIFIER] FAIL <name> :: AssertionError: expected …` 报错文本（`parseUiOutput` + `classifyUiFailure` 解析），
不再是「所有失败一律当作断言失败」；两个测试子进程退出码 `api=1 ui=1`（有失败用例时的正常退出码）；既有单元测试 4/4。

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
== start backend on 127.0.0.1:49768 (fresh sqlite db)
== run API suite (node:test, black-box HTTP)
  [PERF] filtered-list p95_ms=0.70 mean_ms=0.55 max_ms=0.76 n=20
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

（本次运行 `[PERF]` 实测：`p95_ms=0.70 mean_ms=0.55 max_ms=0.76 n=20`，阈值 p95 < 500 ms。UI 撤销用例在本轮改为**强制走
`POST /api/tickets/bulk-status`**（仍允许串行或并行、按原状态分组多次调用），参考解实现（按原状态分组发 2 条 bulk-status）通过。）

## 6. 恢复初始 workspace 并确认干净

```
$ git checkout -- workspace && git clean -fd workspace     # exit 0
Removing workspace/backend/src/tickets/tags.controller.ts
$ git status --short
（空）
```

## 7. verifier 自检：判定逻辑单测（`node verifier/selftest.mjs`，36 条）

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
  [OK]   solution: solver adds extra passing unit tests (backend + frontend) -> verdict true
  [OK]   solution: identical extra unit tests but the UI summary still uses the old count -> verdict false
  [OK]   solution: a solver-added unit test fails -> verdict false
  [OK]   solution: a solver-added unit test is skipped -> verdict false
  [OK]   baseline: UI-NEW failure with a non-assertion error (TypeError) -> verdict false
  [OK]   baseline: UI-NEW failure with an infrastructure error -> verdict false
  [OK]   parseUiOutput: classifies assertion / TypeError / infrastructure failures separately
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

## 8. verifier 自检：真实故障注入（`node verifier/selftest.mjs --integration`，10 项；在一次性干净 clone 中运行）

```
$ node verifier\selftest.mjs --integration      # exit 0
（36 条单测同上，略）

== integration: fault injections against workspace
  [OK]   sanity: baseline (full) passes with exit code 0
  [OK]   inject: solution mode on the unpatched workspace -> NOT MET (exit 1)
  [OK]   inject: backend build broken -> NOT MET with an infra reason
  [OK]   inject: backend crashes on start -> baseline NOT MET (infra anomaly)
  [OK]   inject: regression broken (default pageSize 10 -> 20) -> baseline NOT MET
  [OK]   inject: a UI-NEW test fails with an unexpected TypeError (not an assertion) -> baseline NOT MET
  [OK]   sanity: reference solution (full) passes with exit code 0
  [OK]   accept: a solver adds legal extra unit tests (backend + frontend) -> solution still passes (exit 0)
  [OK]   inject: all 33 results PASS but UI runner exits non-zero -> NOT MET
  [OK]   inject: test program prints every PASS mark then exits abnormally -> NOT MET

selftest: ALL OK (unit + integration)
```

封板指令要求的针对性验证与对应结果：

| 封板检查项 | 实现 | 结果 |
|---|---|---|
| 额外合法单元测试能够通过 | `accept`：在参考解状态下新增后端 `backend/src/tickets/solver_extra.spec.ts`（1 条通过）与前端 `frontend/src/app/solver-extra.spec.ts`（1 条通过），跑 `--mode solution` | ✅ 退出码 0、`verdict: true`；`workspaceFrontendTests` 由 2 变为 3，UI vitest 汇总按实际通过数（7+3=10）核对通过；新增的后端用例作为 `UNIT-BACKEND adds a passing backend unit test` 出现在结果里，未被判为「unexpected test」 |
| baseline 非断言类型的 UI 失败必须被拒绝 | `inject`：`VERIFIER_SELFTEST_UI_TYPEERROR=1` 让 UI-NEW 用例以 `TypeError` 失败（打印 `[VERIFIER] FAIL UI-NEW … :: TypeError: selftest: unexpected runtime TypeError …`） | ✅ baseline 判 NOT MET（退出码 1），原因含 `baseline: NEW test "UI-NEW …" failed with a non-assertion error (kind: other), not an assertion` |
| 全 PASS 但进程非零退出的注入仍然被拒绝 | 既有两个注入保留：`VERIFIER_SELFTEST_UI_EXIT_NONZERO=1`（afterAll 抛错）与 `VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS=1`（`api.test.mjs` 的 `after()` 以 3 退出） | ✅ 两项均判 NOT MET（原因含 `ui: runner exit code 1` / `api: runner exit code 3`） |
| 原有单元测试必须存在且通过、新增测试也不得失败 | `evaluate()` 对 `manifest.unit.tests` 逐条精确核对（缺失/重复 → NOT MET），额外测试允许存在但必须通过且未被跳过；前端打包 spec 必须仍在且 ≥2 条通过 | ✅ 单测覆盖：缺/删既有用例 → NOT MET；新增用例失败/被跳过 → NOT MET；新增用例全部通过 → verdict true |

## 9. 汇总（命令 / 退出码 / 检查项数量 / 判定）

| 步骤（均在干净 clone `d7acf2e` 上执行） | 退出码 | 检查项（通过/总数） | 判定 |
|---|---:|---:|---|
| `npm ci`（backend） | 0 | — | added 280 packages |
| `npm ci`（frontend） | 0 | — | added 469 packages |
| `backend: npm test` | 0 | 3/3 | pass |
| `frontend: npx ng test --watch=false` | 0 | 2/2 | pass |
| `verifier --mode baseline` | 0 | REG 10/10、NEW 0/19、UNIT 4/4（总 33） | VERDICT: OK（`runners: api=1 ui=1`） |
| `reference-solution/apply.mjs` | 0 | — | 两个补丁应用成功（9 files, +751/-46） |
| `verifier --mode solution` | 0 | REG 10/10、NEW 19/19、UNIT 4/4（总 33） | VERDICT: OK（`runners: api=0 ui=0`） |
| `git checkout -- workspace && git clean -fd workspace` | 0 | — | 回到初始 workspace，`git status` 干净 |
| `verifier/selftest.mjs` | 0 | 36 条判定逻辑单测 | selftest: ALL OK (unit only) |
| `verifier/selftest.mjs --integration`（一次性 clone） | 0 | 36 条单测 + 10 项集成注入 | selftest: ALL OK (unit + integration) |
| `git rev-parse HEAD` / `git status --short` | 0 | — | `d7acf2e325b080d5b39e539e737a0da6f0bf0e6e`，工作区干净 |

### 检查项分布（33 项，见 `verifier/manifest.json`）

| 套件 | REG | NEW | 小计 |
|---|---:|---:|---:|
| API（`verifier/api.test.mjs`） | 7 | 15 | 22 |
| UI（`verifier/ui/verifier.spec.ts`） | 3 | 4 | 7 |
| 既有单元测试（随附：后端 3 + 前端 `src/app/app.spec.ts` 2） | — | — | 4 |
| 合计 | 10 | 19 | **33** |

（解题者额外新增的单元测试不属于这 33 项，会被允许并要求通过。）

## 10. 实际性能数值（来自 solution 运行的 `[PERF]` 诊断行）

```
[PERF] filtered-list p95_ms=0.70 mean_ms=0.55 max_ms=0.76 n=20
```

场景：12 条动态工单全部打上同一标签，连续 20 次 `GET /api/tickets?tag=<tag>&status=open&pageSize=10`（本地 127.0.0.1）；阈值 p95 < 500 ms。

## 11. 与上一版记录（`20843e3`）的差异

- **允许解题者新增单元测试**：`evaluate()` 不再对 `unit` 套件做「完全一致」的清单比对——`manifest.unit.tests` 中随附的 4 项必须存在（各恰好 1 次）且通过；
  额外新增的单元测试允许存在，但必须通过且未被跳过；`run.mjs` 的前端检查由「`total === 2`」改为「随附 `src/app/app.spec.ts` 仍在且 ≥2 条通过、
  全部通过、无跳过」，并把**实际通过的 workspace 前端测试数**（`workspaceFrontendTests`）传给判定，用于核对 UI 套件的 vitest 汇总
  （`total = 7 + workspaceFrontendTests`）。API / UI 套件的清单仍是**精确**比对（缺一条、多一条、重复、改名都判 NOT MET）。
- **修复 UI baseline 失败类型识别**：`parseUiOutput()` 解析 `[VERIFIER] FAIL <name> :: <detail>` 的报错文本，新增 `classifyUiFailure()`
  区分 `assertion`（`AssertionError` / `expected … to …`）、`infra`（连接类错误）、`other`（`TypeError` 等运行时异常、运行器异常）；
  baseline 下 NEW/UI-NEW 只接受 `assertion`，`other` / `infra` 分别给出不同原因并判 NOT MET。
- **保持撤销的 bulk-status 接口契约**：`drainTicketMutations()` 只匹配 `POST /api/tickets/bulk-status`（串行或并行均可、按原状态分组可多次调用），
  逐条校验 `ids`（非空数组）与 `status`（合法状态值），并在撤销后断言「不得出现逐条 `PATCH /api/tickets/:id`」；不再接受用 PATCH 绕过接口契约。
- **统一 TASK.md 验收表述**：验收标准第 1 条明确「随附 `workspace/` 是初始解题状态（不含 F1–F5）；解题者在 `workspace/` 内实现后需全部通过；
  应用 `reference-solution/patches/` 后即达到该状态」；第 4 条补充「既有单元测试必须保留并通过；可以新增自己的单元测试（新增测试同样必须通过）」；
  与 `初始状态说明（重要）` 段落口径一致。
- 自检规模：36 条判定逻辑单测（+7：新增测试通过/失败/跳过、UI 报错类型解析等）+ 10 项集成注入（+2：额外合法单测通过、UI TypeError 被拒）。
- 本轮只在 `20843e3` 之上追加常规 commit，未改写历史、未 force push。
