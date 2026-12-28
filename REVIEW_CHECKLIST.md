# 工程师复核清单（verifier 独立设计与复核）

> 用途：供**项目负责人 / 复核工程师**实际打开仓库、运行命令后逐项核对 verifier 与题包，并把结论如实填在文末「复核结论记录」中。
>
> - 本清单只列**可复核的事实与命令**，不预设结论；文末结论区当前为**空白（待实际复核后填写）**，未填写任何人工签名或复核结论。
> - 复核建议在一次性干净 clone 中进行（`git clone https://github.com/yunfeng-tian/clawhunt-task-18755` → `cd` → 用 Node.js 24.x 执行 `npm ci`）。
> - `verifier/selftest.mjs --integration` 会临时改动并恢复 `workspace/`，因此**只在可丢弃的干净 clone 中运行**。
> - 该 clone 跑的验证记录见 `VERIFICATION.md`（被验证 commit：`d7acf2e`；其后只有文档 commit）。

## 0. 复核环境与前置

```bash
node -v            # 期望 v24.x（本次记录为 v24.24.0；engines: ^22.12.0 || >=24.0.0）
npm -v             # 本次记录为 11.21.3
cd workspace/backend  && npm ci
cd workspace/frontend && npm ci
```

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 0.1 | 依赖可从干净 clone 安装、版本锁定 | 上面两条 `npm ci` | 退出码 0；无 `EBADENGINE`；`package-lock.json` 存在且未变 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 0.2 | 初始 `workspace/` 干净、不含新功能 | `git status --short`；`git ls-files workspace \| grep -E "tags\.controller\|__verifier__"` | 无输出；初始 workspace 无 `/api/tags`、`bulk-status`、`history` 实现 | ☐ 通过 ☐ 存疑 ☐ 不通过 |

## 1. 功能与回归测试覆盖

对照 `TASK.md` F1–F5 与 `verifier/manifest.json`（33 项 = API 22 + UI 7 + 既有单元测试 4）：

```bash
node verifier/run.mjs --mode baseline --target workspace    # 初始 workspace
node reference-solution/apply.mjs --target workspace
node verifier/run.mjs --mode solution --target workspace    # 参考解
```

| 编号 | 复核内容 | 看什么 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 1.1 | 既有行为回归（REG / UI-REG，共 10 条） | `verifier/lib.mjs` `manifest.api.reg` / `manifest.ui.reg`；baseline 输出 | baseline 下 10 条全 `[PASS]` | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 1.2 | 新功能覆盖 F1–F5（NEW / UI-NEW，共 19 条） | `verifier/README.md` 用例清单逐条对照 `TASK.md` F1–F5 | 每个功能点（标签 CRUD、挂/解标签、组合筛选、分页 total、批量改状态、历史、前端筛选条/多选/撤销/详情标签与历史）都有对应用例 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 1.3 | baseline / solution 期望 | 两条命令的末尾三行 | baseline：`REG 10/10`、`NEW 0/19`（全 `<assertion>`）、`UNIT 4/4`、`runners: api=1 ui=1`、退出码 0；solution：`33/33`、`runners: api=0 ui=0`、退出码 0 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 1.4 | 用例与 manifest 一一对应 | `verifier/manifest.json` | 名称、分组、数量与 `run.mjs` 打印的 `[PASS]/[FAIL]` 列表一致 | ☐ 通过 ☐ 存疑 ☐ 不通过 |

## 2. 正确性及边界条件

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 2.1 | 入参校验（400 / 404 / 409） | 阅读 `verifier/api.test.mjs` 中 `NEW tag validation …`、`NEW bulk status validation and atomicity`、`REG invalid queries return 400` | 覆盖：非法 status / page / pageSize；tag name 空/超长；color 非 `#rrggbb` 与缺省；actor 为 `''`/空白/`null`/数字/超长；非数组或非法 `ids` | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 2.2 | 幂等与原子性 | 同上 `NEW history idempotency`、`NEW bulk status validation and atomicity`、`NEW tags attach and detach on a ticket` | 重复挂/解标签不新增历史；同状态 PATCH 不新增；有效+非法混合的 bulk-status 返回 400 且不产生任何变更/历史 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 2.3 | 顺序契约 | `verifier/api.test.mjs` 中 `assert.deepEqual(res.body.updated, [...])`；`NEW list order and tags order`；`NEW history … newest first` | 批量结果数组保持 `ids` 输入顺序（重复 id 只计一次）；列表 `createdAt DESC, id DESC`；tags / `GET /tags` 按 name 升序；历史最新在前 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 2.4 | 三条件组合筛选与分页 total | `NEW tag filter combined with q and status`、`NEW tag filter pagination and total` | tag+status+q 同时生效；缺任一条件不命中；tag 大小写不敏感；越界页 `items: []`；未知 tag → total 0 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 2.5 | 动态数据（防写死） | 阅读 NEW 用例：是否用 `POST /api/tickets`、`POST /api/tags` 现场创建并在结束时清理 | 不依赖种子 id 的状态期望；每个测试自建数据并清理 | ☐ 通过 ☐ 存疑 ☐ 不通过 |

## 3. 不完整实现的拒绝机制（fail-closed）

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 3.1 | 缺用例 / 多出 / 重复 / 改名 / skip | `node verifier/selftest.mjs`（判定逻辑单测前 12 条） | 全部判 NOT MET，并打印具体原因 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 3.2 | 构建 / 启动 / 解析失败 | 同上单测 `infrastructure failure …`；或按 `verifier/selftest.mjs` 的注入方式手工复现 | 进入 `infra` 原因并判 NOT MET（不会因为「没跑到的用例都算过」而放行） | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 3.3 | 部分实现 | 只应用 `patches/backend.patch`（不加前端补丁）后跑 `--mode solution` | UI-NEW 失败 → NOT MET；只应用 `patches/frontend.patch` 时 API 侧的 NEW 失败 → NOT MET | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 3.4 | `--skip-api` / `--skip-ui` 的部分运行 | `node verifier/run.mjs --mode baseline --skip-ui` | 输出 `PARTIAL`，JSON `partial=true`、`verdict=false`，退出码 3 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 3.5 | 提示（不是结论） | 该节 3.1–3.4 均为 verifier 自带自检 + 交付方实测结果，需要复核人**亲自运行**后再确认 | — | — |

## 4. 测试规避和运行异常的识别

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 4.1 | 「全部 PASS 但进程异常退出」被拒 | `verifier/selftest.mjs --integration` 中的 `inject: all 33 results PASS but UI runner exits non-zero` 与 `inject: test program prints every PASS mark then exits abnormally`；或手工：`VERIFIER_SELFTEST_UI_EXIT_NONZERO=1 node verifier/run.mjs --mode solution --target workspace`（参考解状态） | 判 NOT MET（原因含 `ui: runner exit code 1` / `api: runner exit code 3`） | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 4.2 | baseline 失败类型区分 | `VERIFIER_SELFTEST_UI_TYPEERROR=1 node verifier/run.mjs --mode baseline --target workspace`（初始 workspace 状态）；阅读 `verifier/lib.mjs` 的 `classifyUiFailure()` 与 `parseTap()` | 真实断言失败记 `assertion`；`TypeError` 等记 `other`；连接类记 `infra`；baseline 只接受 `assertion`，`other`/`infra` 判 NOT MET | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 4.3 | TAP 计划行与汇总一致性 | `verifier/lib.mjs` `evaluate()` 中对 `plan` / `# tests/# pass/# fail/# cancelled/# skipped/# todo` 的核对；单测 `TAP …` 各条 | 计划行缺失、汇总与解析结果不符、cancelled/skipped/todo > 0 → NOT MET | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 4.4 | UI 汇总与既有前端单测 | 同文件 UI 段：`Tests N passed (N)` 与 `7 verifier UI + workspace 前端单测实际通过数` 比对 | 汇总缺失、`total`/`passed`/`failed` 不吻合、有 skipped/todo → NOT MET | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 4.5 | 既有单测被删改 | 删除 `workspace/backend/src/tickets/tickets.service.spec.ts` 或在 `workspace/frontend/src/app/app.spec.ts` 里删掉一条后跑 baseline | 判 NOT MET（`unit: missing required test` 或前端随附 spec 数量不足）；复核后请 `git checkout -- workspace` 恢复 | ☐ 通过 ☐ 存疑 ☐ 不通过 |

## 5. 合法替代实现的兼容性

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 5.1 | 只走 HTTP 与 DOM 契约 | 阅读 `verifier/api.test.mjs`（仅 `fetch`）与 `verifier/ui/verifier.spec.ts`（仅 `aria-label` / `data-testid` / `HttpTestingController`） | 不 import 被测源码、不查表结构、不断言内部函数名 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 5.2 | 允许解题者新增单元测试 | `verifier/selftest.mjs` 的 `accept: a solver adds legal extra unit tests …`；单测 `solver adds extra passing unit tests … -> verdict true` | 新增后端/前端合法单元测试后 `--mode solution` 仍退出码 0（不因测试数量变化被拒）；新增测试失败/被跳过 → NOT MET | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 5.3 | 撤销允许串行或并行，但保持 bulk-status 契约 | `verifier/ui/verifier.spec.ts` `drainTicketMutations()` 与其调用处 | 只接受 `POST /api/tickets/bulk-status`（可多次调用、串行或并行），校验 `ids` 非空与 `status` 合法；出现逐条 `PATCH /api/tickets/:id` 判失败 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 5.4 | 标签增删不绑定内部路径 | 同文件 `drainDetailFollowUps()` | 允许本地更新或刷新 `GET /api/tickets/:id`、`/history`、`/api/tags`，以 DOM 最终状态判定 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 5.5 | 存储与历史实现自由 | `verifier/README.md`「为什么能同时做到…」；`verifier/api.test.mjs` 是否触碰数据库 | 独立标签表 / JSON 列、service / 触发器写历史等实现都可过（用例只看 HTTP 与 DOM） | ☐ 通过 ☐ 存疑 ☐ 不通过 |

## 6. 性能和交互测试范围

| 编号 | 复核内容 | 如何复核 | 期望 | 结论（待填） |
|---|---|---|---|---|
| 6.1 | 性能护栏 | solution 运行输出中的 `[PERF]` 行；阅读 `verifier/api.test.mjs` 的 `NEW performance: filtered list p95 under 500 ms` | 12 条动态工单打标签，连发 20 次 `?tag=&status=open&pageSize=10`；断言 `p95 < 500ms`；记录实测值（本次记录 `p95_ms=0.70`） | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 6.2 | 交互覆盖 | 阅读 `verifier/ui/verifier.spec.ts` 7 条用例 | 覆盖：标签筛选条（选中/取消/重置 page=1）、批量改状态与混合原状态撤销、翻页/筛选清空已选、详情页标签增删与历史时间线 | ☐ 通过 ☐ 存疑 ☐ 不通过 |
| 6.3 | 交互判定不依赖内部状态 | 同上 | 断言只读 DOM（`data-testid` / `aria-label` / 文本）与拦截到的 HTTP 请求 | ☐ 通过 ☐ 存疑 ☐ 不通过 |

---

## 复核结论记录（当前：待负责人实际复核后填写）

> 以下字段**尚未填写**；任何人工签名、复核日期与结论都必须在复核人实际完成复核后由其本人填写。

| 字段 | 内容 |
|---|---|
| 复核人（项目负责人 / 工程师） | 【待填】 |
| 复核日期 | 【待填】 |
| 复核所用 commit SHA | 【待填】 |
| 运行的命令与退出码（可附） | 【待填】 |
| 结论（通过 / 有条件通过 / 不通过） | 【待填】 |
| 备注 / 需要修复的问题 | 【待填】 |
| 签名（如平台要求） | 【待填】 |

## 参考：本次交付方实测记录（非人工复核结论）

- `VERIFICATION.md`：最终封板时在一次性干净 clone（Node v24.24.0 / npm 11.21.3）中执行的完整命令、原始输出、退出码：`npm ci`（后端 280 / 前端 469 packages）→ 既有单测 3/3、2/2 → `--mode baseline` 退出码 0（REG 10/10、NEW 0/19 全 `<assertion>`、UNIT 4/4，`runners: api=1 ui=1`）→ `apply.mjs` → `--mode solution` 退出码 0（33/33，`runners: api=0 ui=0`，`[PERF] p95_ms=0.70`）→ `selftest.mjs`（36 条判定单测）→ `selftest.mjs --integration`（36 条单测 + 10 项故障注入全 `[OK]`）。
- 这些是**交付方的自动化实测**，不等于人工复核结论；人工复核结论请填写在上方表格。
