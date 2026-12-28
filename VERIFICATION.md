# VERIFICATION — 真实运行记录（命令 + 原始输出）

> 说明：以下均为在本机**实际执行**的命令与**原始输出**（仅清理了 ANSI 颜色码/换行差异，未改数值与文字）。
> 所有运行都在同一台机器、同一份代码上完成；每次 verifier 运行使用随机端口 + 全新的临时 SQLite 文件。

## 环境

```
$ node -v
v24.14.1
$ npm -v
11.11.0
$ powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).Caption; [System.Environment]::OSVersion.VersionString"
Microsoft Windows 11 家庭版 中文版
Microsoft Windows NT 10.0.26300.0
```

依赖安装（各目录一次）：

```
workspace/backend : npm ci   → added 281 packages（npm 11.11.0, registry https://registry.npmmirror.com）
workspace/frontend: npm ci   → Packages installed successfully (Angular CLI 21.2.28)
```

## 0) 仓库状态

```
$ git log --oneline -2
52788f0 Add TASK.md, verifier, reference-solution patches, sources/LICENSE and docs
d6e1a58 Initial workspace: NestJS + Angular ticket board (existing features only)
```

初始 workspace 处于「既有功能完好、新功能未实现」的状态（`workspace/` 下只有 tickets/comments 相关代码，没有 tags / bulk-status / history）。

## 1) 初始 workspace 的既有测试

### 后端（vitest）

```
$ cd workspace/backend && npm test

> ticket-board-backend@1.0.0 test
> vitest run

 RUN  v5.1.2 D:/03-Projects/clawhunt/deliveries/18755/workspace/backend

 ✓ src/tickets/tickets.service.spec.ts (3 tests) 10ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  18:33:22
   Duration  509ms
```

### 前端（ng test → vitest + jsdom）

```
$ cd workspace/frontend && npx ng test --watch=false

Application bundle generation complete. [1.190 seconds]

 RUN  v4.1.12 D:/03-Projects/clawhunt/deliveries/18755/workspace/frontend

 ✓ src/app/app.spec.ts (2 tests) 31ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  18:33:26
   Duration  1.57s
```

### 构建

```
$ cd workspace/backend && npm run build          # nest build → dist/main.js（exit 0）
$ cd workspace/frontend && npx ng build
Application bundle generation complete. [2.473 seconds]
Initial total 236.41 kB ｜ Estimated transfer size 64.17 kB
Output location: .../workspace/frontend/dist/frontend
```

## 2) verifier：初始 workspace（--mode baseline）

```
$ node verifier/run.mjs --mode baseline --target workspace
verifier: mode=baseline target=D:\03-Projects\clawhunt\deliveries\18755\workspace
== build backend
== start backend on 127.0.0.1:51738 (db: C:\Users\lsxin\AppData\Local\Temp\ticket-verifier-lpMHaJ\verifier.sqlite)
== run API suite (node:test, black-box HTTP)
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
  [PASS] (reg) REG health endpoint
  [PASS] (reg) REG list tickets default paging
  [PASS] (reg) REG filters and paging
  [PASS] (reg) REG invalid queries return 400
  [PASS] (reg) REG ticket create / read / patch / delete
  [PASS] (reg) REG comments add and list
  [PASS] (reg) REG unknown ticket returns 404
  [FAIL] (new) NEW tags CRUD
  [FAIL] (new) NEW tags attach and detach on a ticket
  [FAIL] (new) NEW tag filter combined with q and status
  [FAIL] (new) NEW tag filter pagination and total
  [FAIL] (new) NEW history on status change via PATCH
  [FAIL] (new) NEW history on tag add and remove, newest first
  [FAIL] (new) NEW bulk status happy path with unchanged and notFound
  [FAIL] (new) NEW bulk status validation and atomicity
  [FAIL] (new) NEW bulk status with explicit actor is recorded
  [FAIL] (new) NEW tag ticketCount and tag delete detaches from tickets
  [FAIL] (new) NEW performance: filtered list p95 under 500 ms
  [PASS] (reg) UI-REG list renders tickets and filters by status
  [PASS] (reg) UI-REG search input sends q and resets to page 1
  [PASS] (reg) UI-REG detail renders the ticket and its comments
  [FAIL] (new) UI-NEW list renders tag chips and filters by tag
  [FAIL] (new) UI-NEW list bulk status change and undo
  [FAIL] (new) UI-NEW detail shows tags and history, adds and removes a tag

REG: 10/10 pass | NEW: 0/14 pass
VERDICT: OK — baseline expectation: REG all pass (10/10), NEW all fail (14/14)
```

## 3) 应用参考解，再跑 verifier（--mode solution）

```
$ node reference-solution/apply.mjs --target workspace
applied D:\03-Projects\clawhunt\deliveries\18755\reference-solution\patches\backend.patch
applied D:\03-Projects\clawhunt\deliveries\18755\reference-solution\patches\frontend.patch
reference solution applied to D:\03-Projects\clawhunt\deliveries\18755\workspace

$ node verifier/run.mjs --mode solution --target workspace
verifier: mode=solution target=D:\03-Projects\clawhunt\deliveries\18755\workspace
== build backend
== start backend on 127.0.0.1:60304 (db: C:\Users\lsxin\AppData\Local\Temp\ticket-verifier-rXt3vQ\verifier.sqlite)
== run API suite (node:test, black-box HTTP)
== run UI suite (ng test --watch=false, vitest + jsdom)

== results
  [PASS] (reg) REG health endpoint
  [PASS] (reg) REG list tickets default paging
  [PASS] (reg) REG filters and paging
  [PASS] (reg) REG invalid queries return 400
  [PASS] (reg) REG ticket create / read / patch / delete
  [PASS] (reg) REG comments add and list
  [PASS] (reg) REG unknown ticket returns 404
  [PASS] (new) NEW tags CRUD
  [PASS] (new) NEW tags attach and detach on a ticket
  [PASS] (new) NEW tag filter combined with q and status
  [PASS] (new) NEW tag filter pagination and total
  [PASS] (new) NEW history on status change via PATCH
  [PASS] (new) NEW history on tag add and remove, newest first
  [PASS] (new) NEW bulk status happy path with unchanged and notFound
  [PASS] (new) NEW bulk status validation and atomicity
  [PASS] (new) NEW bulk status with explicit actor is recorded
  [PASS] (new) NEW tag ticketCount and tag delete detaches from tickets
  [PASS] (new) NEW performance: filtered list p95 under 500 ms
  [PASS] (reg) UI-REG list renders tickets and filters by status
  [PASS] (reg) UI-REG search input sends q and resets to page 1
  [PASS] (reg) UI-REG detail renders the ticket and its comments
  [PASS] (new) UI-NEW list renders tag chips and filters by tag
  [PASS] (new) UI-NEW list bulk status change and undo
  [PASS] (new) UI-NEW detail shows tags and history, adds and removes a tag

REG: 10/10 pass | NEW: 14/14 pass
VERDICT: OK — solution/submission expectation: all tests pass (24/24)
```

参考解状态下，既有单元测试依旧通过：

```
$ cd workspace/backend && npm test
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  490ms

$ cd workspace/frontend && npx ng test --watch=false
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.47s
```

## 4) 恢复初始状态

```
$ git checkout -- workspace && git clean -fd workspace
Removing workspace/backend/src/tickets/tags.controller.ts
```

仓库在 `main` 分支提交的状态即「初始 workspace + 题包（TASK.md / verifier / reference-solution / docs）」；解题者从 `workspace/` 开始，应用参考解用 `node reference-solution/apply.mjs`（见 `reference-solution/README.md`）。

## 附：一条消息级冒烟（示例，非正式记录）

```
GET  /api/health          → 200 {"status":"ok"}
GET  /api/tickets?pageSize=2 → 200 {"total":60,"page":1,"pageSize":2,...}
GET  /api/tickets/1       → 200 {... "comments":[]}        （初始 workspace 没有 tags/history 字段）
POST /api/tickets         → 201 {"id":61,"status":"open",...}
GET  /api/tickets?status=nope → 400
GET  /api/tickets/99999   → 404
GET  /api/tags            → 404                            （初始 workspace 未实现）
```
