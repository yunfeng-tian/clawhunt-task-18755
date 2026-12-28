# 工单管理系统 · 标签体系 + 组合筛选 + 批量改状态与操作历史（NestJS + Angular 全栈功能开发题包）

> 一份**完整、可运行、可判分**的「真实开发场景 · 全栈任务」评测题：
> 初始 workspace（既有工单系统，功能完好）+ 任务说明 + 参考解补丁 + 独立 verifier。

## 仓库结构

```
.
├── TASK.md                      任务说明（给解题者看的需求、接口契约、验收标准）
├── README.md                    本文件（给验收人看的说明 + 复现命令）
├── VERIFICATION.md              真实运行记录（命令 + 原始输出 + 环境版本）
├── sources.md                   来源与授权说明（原创声明、依赖许可证清单）
├── LICENSE                      MIT
├── workspace/                   ★ 初始 workspace（解题起点）
│   ├── README.md                运行说明
│   ├── backend/                 NestJS 后端（Nest 12 + better-sqlite3 + SQLite）+ 既有单元测试
│   └── frontend/                Angular 前端（Angular 21 + signals + HttpClient）+ 既有组件测试
├── reference-solution/          ★ 参考解（unified diff 补丁 + 一键应用脚本 + 说明）
│   ├── README.md
│   ├── apply.mjs
│   └── patches/{backend,frontend}.patch
└── verifier/                    ★ 独立验收脚本（黑盒 API + UI 测试 + 编排器）
    ├── README.md
    ├── run.mjs
    ├── api.test.mjs
    └── ui/verifier.spec.ts
```

## 题目一句话

为既有的 NestJS + Angular 工单管理系统，新增：**标签体系**、**标签/状态/关键词组合筛选（含分页与 total）**、**批量改状态（含校验、原子性）**、**操作历史（时间线）**，以及对应的 Angular 列表页/详情页交互；**不破坏既有功能**。

## 环境与版本（本次验证使用）

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11（x64） |
| Node.js | v24.14.1 |
| npm | 11.11.0 |
| 后端 | NestJS 12.0.1 / TypeScript 6.0.2 / better-sqlite3 13.2.0（SQLite 内置）/ vitest 5.1.2 |
| 前端 | Angular 21.2.x / TypeScript 5.9.x / vitest 4.1.x + jsdom（`@angular/build:unit-test`） |
| 外部服务 | 无（SQLite 本地文件，无数据库服务/网络依赖） |

## 快速开始（复现）

```bash
# 1) 安装依赖（后端、前端各自安装）
cd workspace/backend  && npm ci && cd ../..
cd workspace/frontend && npm ci && cd ../..

# 2) 既有测试
cd workspace/backend  && npm test && cd ../..        # vitest：3 tests pass
cd workspace/frontend && npx ng test --watch=false && cd ../..   # vitest + jsdom：2 tests pass

# 3) 构建并启动后端（默认 3000 端口；可用 PORT / DB_PATH 覆盖）
cd workspace/backend && npm run build && node dist/main.js

# 4) 构建前端（可选：gzip 后约 64 kB）
cd workspace/frontend && npm run build
```

## 验收（verifier）

```bash
# 初始 workspace：既有回归（REG）必须全过，新功能（NEW）必须全挂
node verifier/run.mjs --mode baseline --target workspace

# 参考解：把补丁打到 workspace 后，24 条用例必须全部通过
node reference-solution/apply.mjs --target workspace
node verifier/run.mjs --mode solution --target workspace

# 恢复初始状态（如仓库是 git 仓库）
#   git checkout -- workspace   或   git apply -R reference-solution/patches/*.patch
```

实测结果（详见 `VERIFICATION.md` 的原始输出）：

| 运行 | API 套件（18 条） | UI 套件（6 条） | 判定 |
|---|---|---|---|
| `--mode baseline`（初始 workspace） | REG 7/7 通过；NEW 0/11 通过 | UI-REG 3/3 通过；UI-NEW 0/3 通过 | VERDICT: OK |
| `--mode solution`（参考解） | REG 7/7、NEW 11/11 通过 | UI-REG 3/3、UI-NEW 3/3 通过 | VERDICT: OK（24/24） |

## 验收标准对照

| 验收标准 | 如何满足 |
|---|---|
| 1. 题目完整：任务说明、初始 workspace、参考解、verifier 齐全 | `TASK.md` + `workspace/`（可运行、既有功能全绿、新功能未实现）+ `reference-solution/`（补丁，打好后全绿）+ `verifier/`（24 条用例） |
| 2. 环境可独立启动并稳定复现 | `npm ci` 后 `npm run build` + `node dist/main.js` 即可；SQLite 本地文件 + 固定种子；无外部服务；verifier 每次使用随机端口 + 全新临时数据库 |
| 3. verifier 由工程师独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互 | API 套件覆盖功能（11 条 NEW）+ 回归（7 条 REG）+ 边界/非法入参/原子性/幂等；UI 套件覆盖交互（标签筛选、批量改状态与撤销、标签编辑、历史时间线，共 6 条）；性能护栏用例（过滤列表 p95 < 500ms） |
| 4. 不完整实现与规避测试不通过；不同正确实现均通过 | 断言只走 HTTP 与 DOM 契约（见 `verifier/README.md` 的专门说明）：部分实现会挂对应用例；写死响应 / 删改既有测试会在回归与动态创建数据的用例上失败；存储与实现方式自由（表结构/JSON 列、service/触发器写历史均可） |
| 5. 附来源与授权说明 | `sources.md`（原创声明、合成种子数据、依赖许可证清单）+ `LICENSE`（MIT，覆盖 AI 模型训练与评测并允许改写加工） |

## 参考解与「其它正确实现」

- 参考解只是**一种**实现（新增 `tags` / `ticket_tags` / `ticket_history` 三张表；service 内写历史）。
- verifier 不读取数据库表结构、不 import 被测源码，所以：用 JSON 列存标签、用 SQLite 触发器写历史、把历史放入单独服务等其它正确实现同样能通过全部用例。
- 题目没有要求任何 UI 样式/布局，只要求 `aria-label` / `data-testid` 契约与行为。

## 许可与来源

- 代码、文档、种子数据均为**原创**；种子数据为**合成虚构数据**（无真实数据/隐私/凭证）。
- 仓库整体 **MIT License**（见 `LICENSE`），授权覆盖 AI 模型训练与评测并允许改写加工。
- 第三方仅使用公开 npm 依赖（许可证清单见 `sources.md`）。
