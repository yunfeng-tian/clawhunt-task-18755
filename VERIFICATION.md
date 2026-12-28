# VERIFICATION — 真实运行记录（第二轮整改后的完整验证）

> 说明：以下命令与输出均为**在干净 clone 上实际执行**的原始记录（仅去掉了终端颜色码，并把本机路径替换为占位符
> `<repo>` = 干净 clone 的本地路径；verifier 不打印数据库临时路径，故记录中不含用户目录）。
> 记录环境：Windows 11 家庭中文版（NT 10.0.26300，x64）；Node.js v24.14.1；npm 11.11.0。
> 干净 clone 来源：`git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git`（HEAD `91b0302`，第二轮整改提交；基线为 `d76d6af`）。

## 0. 仓库状态与干净 clone

```
$ git clone https://github.com/yunfeng-tian/clawhunt-task-18755.git <repo>
Cloning into '<repo>'...

$ git log --oneline -4
91b0302 fix: external-review round 2 - fail-closed verifier (manifest+selftest), current-page selection, strict color/actor validation, dynamic tests + docs
fd80a02 chore(workspace): declare Node engines (>=22.12 <23 || >=24) in package.json
d76d6af Add VERIFICATION.md (real run logs) and fix apply.mjs patch directory handling
52788f0 Add TASK.md, verifier, reference-solution patches, sources/LICENSE and docs
```

## 1. 干净 clone 安装依赖（npm ci）与依赖版本核对

```
$ cd <repo>/workspace/backend && npm ci
added 281 packages in 9s
$ npm ls --depth=0
ticket-board-backend@1.0.0 <repo>/workspace/backend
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

$ cd <repo>/workspace/frontend && npm ci
added 469 packages in 10s
$ npm ls --depth=0
frontend@0.0.0 <repo>/workspace/frontend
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

**Node.js 兼容性说明**
- `npm ci` 期间 npm 会打印若干 `npm warn EBADENGINE`（`@nestjs/schematics`、`@angular-devkit/core|schematics|schematics-cli` 等 dev 工具链
  声明 Node `^22.22.3 || ^24.15.0 || >=26`；本机为 v24.14.1）——**只是警告**，安装、构建、测试、两套 verifier 运行全部成功。
- 运行期依赖：`better-sqlite3@13.2.0` 要求 Node `>=22`；Angular CLI 21 要求 Node `^20.19 || ^22.12 || >=24` → 交集 `^22.12.0 || >=24.0.0`，
  已在 `workspace/backend/package.json` 与 `workspace/frontend/package.json` 的 `engines` 中声明。

## 2. 初始 workspace：既有测试与构建

```
$ cd <repo>/workspace/backend && npm test        # exit 0
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  549ms

$ cd <repo>/workspace/backend && npm run build   # nest build，exit 0（产出 dist/main.js）

$ cd <repo>/workspace/frontend && npx ng build   # exit 0
main-RSECG5EG.js | main | 236.41 kB | 64.17 kB (gzip)
Initial total 236.41 kB | 64.17 kB
Application bundle generation complete. [1.563 seconds]

$ cd <repo>/workspace/frontend && npx ng test --watch=false   # exit 0
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.48s
```

## 3. verifier：初始 workspace（`--mode baseline`，完整运行）

```
$ node verifier\run.mjs --mode baseline --target workspace
exit=0 duration=8.3s
verifier: mode=baseline target=<repo>\workspace
== build backend
== start backend on 127.0.0.1:52073 (fresh sqlite db)
== run API suite (node:test, black-box HTTP)
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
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

REG: 10/10 pass | NEW: 0/19 pass | total 29

VERDICT: OK — baseline expectation met (29 tests)
(node:66568) [DEP0190] DeprecationWarning: Passing args to a child process with shell option true can lead to security vulnerabilities, as the arguments are not escaped, only concatenated.
(Use `node --trace-deprecation ...` to show where the warning was created)
```

## 4. 应用参考解（`node reference-solution/apply.mjs`）

```
$ node reference-solution\apply.mjs --target workspace
exit=0 duration=0.2s
applied <repo>\reference-solution\patches\backend.patch
applied <repo>\reference-solution\patches\frontend.patch
reference solution applied to <repo>\workspace
```

## 5. verifier：参考解（`--mode solution`，完整运行）

```
$ node verifier\run.mjs --mode solution --target workspace
exit=0 duration=8.5s
verifier: mode=solution target=<repo>\workspace
== build backend
== start backend on 127.0.0.1:59881 (fresh sqlite db)
== run API suite (node:test, black-box HTTP)
  [PERF] filtered-list p95_ms=0.68 mean_ms=0.59 max_ms=0.85 n=20
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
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

REG: 10/10 pass | NEW: 19/19 pass | total 29

VERDICT: OK — solution expectation met (29 tests)
(node:60364) [DEP0190] DeprecationWarning: Passing args to a child process with shell option true can lead to security vulnerabilities, as the arguments are not escaped, only concatenated.
(Use `node --trace-deprecation ...` to show where the warning was created)
```

## 6. 参考解状态下的既有测试

```
$ npm test
exit=0 duration=1.2s

> ticket-board-backend@1.0.0 test
> vitest run


 RUN  v5.1.2 <repo>/workspace/backend

 ✓ src/tickets/tickets.service.spec.ts (3 tests) 12ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  18:53:52
   Duration  504ms (import 81%, transform 14%, tests 3%, worker 2%)
```

```
$ npx ng test --watch=false
exit=0 duration=5.1s
> Building...

√ Building...

Initial chunk files  | Names             |  Raw size
spec-app-app.js      | spec-app-app      |  49.12 kB | 
chunk-CGZBV6BD.js    | -                 |   4.07 kB | 
init-testbed.js      | init-testbed      |   1.21 kB | 
vitest-mock-patch.js | vitest-mock-patch | 974 bytes | 
styles.css           | styles            |  56 bytes | 

                     | Initial total     |  55.43 kB

Application bundle generation complete. [1.212 seconds] - 2026-12-28T10:53:56.149Z


 RUN  v4.1.12 <repo>/workspace/frontend

 ✓  frontend  src/app/app.spec.ts (2 tests) 31ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  18:53:56
   Duration  1.46s (transform 64ms, setup 321ms, import 65ms, tests 31ms, environment 891ms)
```

## 7. 恢复初始状态

```
$ git checkout -- workspace && git clean -fd workspace
exit=0 duration=0.1s
Removing workspace/backend/src/tickets/tags.controller.ts
```

## 8. verifier 自检：判定逻辑单测 + 真实故障注入（`selftest.mjs --integration`）

```
$ node verifier\selftest.mjs --integration
exit=0 duration=21.6s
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
  [OK]   partial run (--skip-ui) -> verdict false + partial true
  [OK]   baseline: REG pass & NEW fail with assertions -> verdict true
  [OK]   baseline: a NEW test passes -> verdict false
  [OK]   baseline: NEW fail with an infrastructure-type error -> verdict false
  [OK]   baseline: a REG test fails -> verdict false

== integration: fault injections against workspace
  [OK]   sanity: baseline (full) passes with exit code 0
  [OK]   inject: solution mode on the unpatched workspace -> NOT MET (exit 1)
  [OK]   inject: backend build broken -> NOT MET with an infra reason
  [OK]   inject: regression broken (default pageSize 10 -> 20) -> baseline NOT MET

selftest: ALL OK (unit + integration)
```

## 9. 汇总（命令 / 退出码 / 用例数量 / 判定）

| 步骤（均在干净 clone 上执行） | 退出码 | 用例数（通过/总数） | 判定 |
|---|---:|---:|---|
| `npm ci`（backend） | 0 | — | added 281 packages |
| `npm ci`（frontend） | 0 | — | added 469 packages |
| `backend: npm test` | 0 | 3/3 | pass |
| `frontend: npx ng test --watch=false` | 0 | 2/2 | pass |
| `backend: npm run build` | 0 | — | 产出 dist/main.js |
| `frontend: npx ng build` | 0 | — | 236.41 kB（gzip 64.17 kB） |
| `verifier --mode baseline` | 0 | REG 10/10、NEW 0/19（总 29） | VERDICT: OK（baseline 期望满足） |
| `reference-solution/apply.mjs` | 0 | — | 两个补丁应用成功 |
| `verifier --mode solution` | 0 | REG 10/10、NEW 19/19（总 29） | VERDICT: OK（solution 期望满足） |
| 参考解后 `backend: npm test` | 0 | 3/3 | pass |
| 参考解后 `frontend: ng test` | 0 | 2/2 | pass |
| `git checkout -- workspace && git clean -fd workspace` | 0 | — | 回到初始 workspace |
| `verifier/selftest.mjs --integration` | 0 | 15 条单测 + 4 条注入 | selftest: ALL OK |

### 用例分布（29 条，见 `verifier/manifest.json`）

| 套件 | REG | NEW | 小计 |
|---|---:|---:|---:|
| API（`verifier/api.test.mjs`） | 7 | 15 | 22 |
| UI（`verifier/ui/verifier.spec.ts`） | 3 | 4 | 7 |
| 合计 | 10 | 19 | 29 |

## 10. 实际性能数值（来自 solution 运行的 `[PERF]` 诊断行）

```
[PERF] filtered-list p95_ms=0.68 mean_ms=0.59 max_ms=0.85 n=20
```

- 场景：12 条动态工单全部打上同一标签，连续 20 次 `GET /api/tickets?tag=<tag>&status=open&pageSize=10`（本地 127.0.0.1）；
- 实测 p95 = **0.68 ms**、mean = 0.59 ms、max = 0.85 ms（阈值：p95 < 500 ms）。

## 11. 与上一版记录（d76d6af）的差异

- 用例数量：24 → **29**（API 18 → 22：新增 `NEW tag validation …`、`NEW list order and tags order`、`NEW history idempotency`、`NEW bulk status mixed original statuses`；UI 6 → 7：新增 `UI-NEW selection is cleared on page change and filter change`，并把 bulk/undo 用例改为混合原状态断言）。
- 新增 `verifier/manifest.json`、`verifier/lib.mjs`、`verifier/selftest.mjs`；`verifier/run.mjs` 改为 fail-closed（构建/启动/解析失败直接 NOT MET，`--skip-*` 只能得到 PARTIAL、退出码 3）。
- 参考解修复：`color` / `actor` 非法入参（仅字段不存在才取缺省值）；前端当前页选择模式（翻页/筛选清空已选）与混合原状态撤销分组。
- 干净 clone + `npm ci` 重新安装并全量重跑（本文档第 1–9 节）。
