# 工单管理系统 · 标签体系 + 组合筛选 + 批量改状态与操作历史（NestJS + Angular 全栈功能开发题包）

> 一份**完整、可运行、可判分**的「真实开发场景 · 全栈任务」评测题：
> 初始 workspace（既有工单系统，功能完好）+ 任务说明 + 参考解补丁 + 独立 verifier（33 项检查：22 API + 7 UI + 4 既有单元测试，fail-closed）。
>
> 第二轮与第三轮（最终收口）整改的变更清单见 `RECTIFICATION.md`；全部真实运行记录见 `VERIFICATION.md`。

## 仓库结构

```
.
├── TASK.md                      任务说明（给解题者看的需求、接口契约、验收标准）
├── README.md                    本文件（题包总览 + 复现命令）
├── VERIFICATION.md              真实运行记录（命令、退出码、原始输出、环境版本）
├── RECTIFICATION.md             第二 / 三轮审查整改清单（问题 → 修改 → 证据）
├── REVIEW_CHECKLIST.md          工程师复核清单（供项目负责人实际复核 verifier；结论区待复核人填写）
├── sources.md                   来源与授权说明（原创声明、依赖许可证清单）
├── LICENSE                      MIT
├── workspace/                   ★ 初始 workspace（解题起点）
│   ├── README.md                运行说明
│   ├── backend/                 NestJS 12 后端（Nest 12 + better-sqlite3 + SQLite）+ 既有单元测试
│   └── frontend/                Angular 21 前端（Angular 21 + signals + HttpClient）+ 既有组件测试
├── reference-solution/          ★ 参考解（unified diff 补丁 + 一键应用脚本 + 说明）
│   ├── README.md
│   ├── apply.mjs
│   └── patches/{backend,frontend}.patch
└── verifier/                    ★ 独立验收脚本（黑盒 API + UI 测试 + 清单 + 自检）
    ├── README.md
    ├── manifest.json            33 项检查的名称与分组（含 4 项既有单元测试；run.mjs 据此 fail-closed 校验）
    ├── lib.mjs                  解析与判定逻辑（evaluate / parseTap / parseUiOutput / parseVitestSummary）
    ├── run.mjs                  编排器（fail-closed：用例清单 + 子进程退出码/信号 + TAP 计划与汇总 + vitest 汇总）
    ├── api.test.mjs             API 套件（22 条）
    ├── ui/verifier.spec.ts      UI 套件（7 条）
    ├── selftest.mjs             verifier 故障注入自检
    └── package.json
```

## 题目一句话

为既有的 NestJS + Angular 工单管理系统，新增：**标签体系**、**标签/状态/关键词组合筛选（含分页与 total）**、**批量改状态（含校验、原子性）**、**操作历史（时间线）**，以及对应的 Angular 列表页/详情页交互（标签筛选条、当前页多选 + 批量改状态 + 撤销、详情页标签编辑与历史时间线）；**不破坏既有功能**。

## 环境与版本（本次验证使用）

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11 家庭中文版（x64, NT 10.0.26300） |
| Node.js | v24.24.0（`package.json` 的 `engines`：`^22.12.0 \|\| >=24.0.0`） |
| npm | 11.21.3 |
| 后端 | NestJS 12.0.1 / TypeScript 6.0.2 / better-sqlite3 13.2.0（SQLite 内置）/ vitest 5.1.2 |
| 前端 | Angular 21.2.x / TypeScript 5.9.x / vitest 4.1.x + jsdom（`@angular/build:unit-test`） |
| 外部服务 | 无（SQLite 本地文件，无数据库服务/网络依赖） |

> 兼容性说明：`better-sqlite3@13.2.0` 要求 Node `>=22`，Angular CLI 21 要求 Node `^20.19 || ^22.12 || >=24`，两者交集为 `^22.12.0 || >=24.0.0`，已在 `workspace/backend/package.json` 与 `workspace/frontend/package.json` 的 `engines` 中声明。

## 快速开始（复现）

```bash
# 1) 安装依赖（后端、前端各自安装，版本由 package-lock.json 锁定）
cd workspace/backend  && npm ci && cd ../..
cd workspace/frontend && npm ci && cd ../..

# 2) 既有测试
cd workspace/backend  && npm test && cd ../..                     # vitest：3 tests pass
cd workspace/frontend && npx ng test --watch=false && cd ../..    # vitest + jsdom：2 tests pass

# 3) 构建并启动后端（默认 3000 端口；可用 PORT / DB_PATH 覆盖）
cd workspace/backend && npm run build && node dist/main.js

# 4) 构建前端（实测 initial total 236.41 kB → gzip 后 64.17 kB）
cd workspace/frontend && npm run build
```

## 验收（verifier）

```bash
# 初始 workspace：既有回归（REG）必须全过，新功能（NEW）必须全挂
node verifier/run.mjs --mode baseline --target workspace

# 参考解：把补丁打到 workspace 后，33 项检查（22 API + 7 UI + 4 既有单元测试）必须全部通过
node reference-solution/apply.mjs --target workspace
node verifier/run.mjs --mode solution --target workspace

# 恢复初始状态（如仓库是 git 仓库）
git checkout -- workspace && git clean -fd workspace

# verifier 自检（36 条判定逻辑单测 + 真实故障注入；--integration 会临时改动 workspace，请在干净 clone 中运行，约 5–10 分钟）
node verifier/selftest.mjs --integration
```

`verifier/run.mjs` 的退出码：`0` 完整通过；`1` 完整运行判定不通过；`2` 前置缺失/参数错误；`3` PARTIAL（用了 `--skip-api` / `--skip-ui`，**不算完整验收**）。

实测结果（完整原始输出见 `VERIFICATION.md`）：

| 运行 | API 套件（22 条 = 7 REG + 15 NEW） | UI 套件（7 条 = 3 UI-REG + 4 UI-NEW） | 既有单元测试（4 项） | 退出码 | 判定 |
|---|---|---|---:|---:|---|
| `--mode baseline`（初始 workspace） | REG 7/7 通过；NEW 0/15 通过（全为 `<assertion>`） | UI-REG 3/3 通过；UI-NEW 0/4 通过 | 4/4 通过 | 0 | VERDICT: OK（REG 10/10，NEW 0/19，UNIT 4/4；`runners: api=1 ui=1`） |
| `--mode solution`（参考解） | REG 7/7、NEW 15/15 通过 | UI-REG 3/3、UI-NEW 4/4 通过 | 4/4 通过 | 0 | VERDICT: OK（33/33；`runners: api=0 ui=0`） |
| `selftest`（单测） | 36 条判定逻辑单测 | — | — | 0 | selftest: ALL OK (unit only) |
| `selftest --integration` | 36 条单测 + 10 项真实故障注入 | — | — | 0 | selftest: ALL OK (unit + integration) |

## 验收标准对照

| 验收标准 | 如何满足 |
|---|---|
| 1. 题目完整：任务说明、初始 workspace、参考解、verifier 齐全 | `TASK.md` + `workspace/`（可运行、既有功能全绿、新功能未实现）+ `reference-solution/`（补丁，打好后全绿）+ `verifier/`（33 项检查 + manifest + 自检） |
| 2. 环境可独立启动并稳定复现 | `npm ci` 后 `npm run build` + `node dist/main.js` 即可；SQLite 本地文件 + 固定种子；无外部服务；verifier 每次使用随机端口 + 全新临时数据库；`package-lock.json` 锁定版本 |
| 3. verifier 独立设计、覆盖功能与回归、含正确性检查与交互/性能 | API 22 条（7 REG + 15 NEW：功能/边界/非法入参/原子性/幂等/顺序/三条件组合/混合原状态/动态数据）+ UI 7 条（交互：标签筛选、批量改状态与混合状态撤销、当前页选择清空、标签编辑与历史）+ 既有单元测试 4 项（后端 3 + 前端 1 组/2 spec，防止改坏或删除既有测试）+ 性能护栏（过滤列表 20 次请求 p95 < 500ms，实测值记录在 `VERIFICATION.md`） |
| 4. 不完整实现与规避测试不通过；不同正确实现均通过 | 断言只走 HTTP 与 DOM 契约（见 `verifier/README.md` 专门说明）；`manifest.json` + fail-closed 编排器保证缺用例/重复/基础设施失败均不会被放行，并把 API / UI 子进程的退出码、信号终止、TAP 计划与汇总、vitest 汇总以及既有单元测试全部纳入判定（全部 PASS 但进程非零退出同样判 NOT MET）；部分实现会挂对应用例；写死响应 / 删改既有测试会在回归与动态数据用例上失败；**解题者可以新增自己的单元测试**（新增测试也必须通过，不会因数量增加被拒）；撤销保持 `POST /api/tickets/bulk-status` 契约（串行或并行均可）；存储与实现方式自由 |
| 5. 附来源与授权说明 | `sources.md`（原创声明、合成种子数据、依赖许可证清单）+ `LICENSE`（MIT，覆盖 AI 模型训练与评测并允许改写加工） |

## 参考解与「其它正确实现」

- 参考解只是**一种**实现（新增 `tags` / `ticket_tags` / `ticket_history` 三张表；service 内写历史；前端当前页选择模式）。
- verifier 不读取数据库表结构、不 import 被测源码，所以：用 JSON 列存标签、用 SQLite 触发器写历史、把历史放入单独服务等其它正确实现同样能通过全部用例。
- 题目没有要求任何 UI 样式/布局，只要求 `aria-label` / `data-testid` 契约与行为。

## 许可与来源

- 代码、文档、种子数据均为**原创**；种子数据为**合成虚构数据**（无真实数据/隐私/凭证）。
- 仓库整体 **MIT License**（见 `LICENSE`），授权覆盖 AI 模型训练与评测并允许改写加工。
- 第三方仅使用公开 npm 依赖（许可证清单见 `sources.md`）。
