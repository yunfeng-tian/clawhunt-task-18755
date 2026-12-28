# 任务：工单管理系统 —— 新增「标签体系 + 组合筛选 + 批量改状态与操作历史」

> 类型：全栈功能开发（NestJS + Angular + SQLite） ｜ 难度：中等 ｜ 交付窗口：72 小时

## 1. 背景

`workspace/` 下是一个可运行的「迷你工单管理系统」：

- `backend/`：**NestJS** 后端（`better-sqlite3` + SQLite 文件），提供工单 CRUD、评论、搜索、状态筛选与分页；
- `frontend/`：**Angular** 前端（standalone 组件 + signals + `HttpClient`），提供工单列表页（搜索/状态筛选/分页）与详情页（状态修改、评论）。

系统当前已经可以正常工作（既有功能），但没有标签、没有批量操作、没有操作历史。本任务要求在不破坏既有功能的前提下，**以全栈方式新增下列功能**。

### 种子数据（不可改动；验收脚本依赖它）

首次启动（数据库为空）时由 `backend/src/db/schema.ts` 的 `seedIfEmpty()` 写入固定种子：

- 60 条工单（`id` 1..60）；
- 状态按 `STATUSES[(i-1) % 3]` 循环：`open, in_progress, done, open, in_progress, done, …`（即 id 1=open、2=in_progress、3=done、4=open…）；
- 优先级 `PRIORITIES[(i*2) % 3]`，经办人 `ASSIGNEES[(i-1) % 4]`（`i % 5 === 0` 时为 `null`）；
- `i % 4 === 0` 的工单各有 2 条评论；
- 标题为 `SUBJECTS[(i-1) % 8] + ' #' + i`（例如 id 7 的标题以 `附件上传失败` 开头，id 8 以 `页面白屏` 开头）；
- 时间戳固定（2026-01-01 起，1 小时/条），无随机数。

> 请不要修改种子数据生成规则、既有接口的语义与字段名。

### 初始状态说明（重要）

`workspace/` 是**初始解题状态**：只包含既有功能（工单 CRUD、评论、搜索、状态筛选、分页），**不包含** 本任务 F1–F5 的任何实现——没有 `/api/tags`、`/api/tickets/bulk-status`、`/api/tickets/:id/history`，没有 `tags` / `history` 字段，没有批量工具栏、标签筛选条、历史时间线等界面。
初始状态下：既有回归用例（REG / UI-REG）全部通过，新增功能用例（NEW / UI-NEW）全部失败；**只有应用参考解（`reference-solution/`）之后，新增功能用例才会全部通过**。

## 2. 既有接口（必须保持可用，回归测试覆盖）

所有接口挂载在 `/api` 前缀下（`main.ts` 里 `setGlobalPrefix('api')`）：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` |
| GET | `/api/assignees` | `['alice','bob','carol','dave']` |
| GET | `/api/tickets?q=&status=&page=&pageSize=` | `{ items, total, page, pageSize }`，按 `createdAt DESC, id DESC` 排序；`status` 非法 / `page` 非正整数 / `pageSize>50` → 400；`q` 同时匹配 title 与 description（LIKE） |
| GET | `/api/tickets/:id` | 工单详情 + `comments: []`；不存在 → 404 |
| POST | `/api/tickets` | `{title, description?, status?, priority?, assignee?}` → 201；`title` 必填（trim 后非空、≤200） |
| PATCH | `/api/tickets/:id` | 局部更新；非法字段值 → 400 |
| DELETE | `/api/tickets/:id` | 204；不存在 → 404 |
| GET | `/api/tickets/:id/comments` | 评论列表（按时间升序） |
| POST | `/api/tickets/:id/comments` | `{author, body}` → 201；空串 → 400 |

## 3. 需要实现的功能

### F1 标签体系（后端）

| 方法 | 路径 | 请求 | 成功响应 | 错误 |
|---|---|---|---|---|
| GET | `/api/tags` | — | 200 `[{ id, name, color, ticketCount }]`，按 `name` 升序（大小写不敏感） | — |
| POST | `/api/tags` | `{ name, color? }` | 201 `{ id, name, color }` | `name` trim 后为空或 >30 字 → 400；`name` 重复（大小写不敏感）→ **409**；`color` 仅在**字段不存在**时取缺省 `#64748b`，若提供则必须是匹配 `^#[0-9a-fA-F]{6}$` 的字符串（`''`、`null`、数字等一律 400），成功时返回小写 |
| DELETE | `/api/tags/:id` | — | 204（同时解除所有工单上的该标签，工单保留） | 不存在 → 404 |
| POST | `/api/tickets/:id/tags` | `{ tagId, actor? }` | 200 `{ tags: [{id,name,color}] }`（该工单当前标签，按 name 升序） | 工单/标签不存在 → 404；`tagId` 非正整数 → 400；**已挂 → 幂等 200**（不重复、不新增历史） |
| DELETE | `/api/tickets/:id/tags/:tagId?actor=` | — | 200 `{ tags: [...] }` | 工单不存在 → 404；未挂该标签（或标签不存在）→ 幂等 200，不变更 |

- `GET /api/tickets` 列表的每个 item、`GET /api/tickets/:id` 的详情都必须带 `tags: [{id, name, color}]`（无标签时为 `[]`）。
- `ticketCount` 为该标签关联的工单数。

### F2 组合筛选（后端）

- `GET /api/tickets` 新增查询参数 `tag`（**按标签名**，大小写不敏感）。
- `tag` 与 `q`、`status`、`page`、`pageSize` **同时生效（AND）**；`total` 必须是「符合全部条件」的总数；分页在过滤之后进行。
- 页码超出范围：`items: []`，`total` 仍为真实总数。
- 未知标签名：200，`total: 0`，`items: []`。

### F3 批量改状态（后端）

`POST /api/tickets/bulk-status`

```jsonc
// 请求
{ "ids": [10, 11, 12, 999999], "status": "done", "actor": "batch" } // actor 可选
// 200 响应
{ "updated": [10, 11], "unchanged": [12], "notFound": [999999] }
```

- 校验（全部 400，**且不得产生任何变更**——请求是原子的）：
  - `ids` 缺失 / 不是数组 / 为空数组 / 含非正整数（或非整数、非数字）→ 400；
  - `status` 不是 `open|in_progress|done` → 400；
  - `actor` 仅在**字段不存在**时取缺省值；若提供则必须是字符串且 trim 后长度为 1–60，否则 400（`''`、`null`、数字、超长都算非法）。
- `ids` 中重复的 id 只计一次；各结果数组**保持输入顺序**（按 `ids` 的出现顺序；重复 id 只计一次），不得重复、不得遗漏：
  - `updated`：存在的、且状态确实发生变化的 id；
  - `unchanged`：存在但状态本来就等于目标状态的 id；
  - `notFound`：不存在的 id。
- 每个被 `updated` 的工单：更新 `status` 与 `updatedAt`，并写一条历史（见 F4，`actor` 缺省为 `"batch"`）。
- 找不到的 id 不影响其它 id（上面例子中 10/11 仍会更新），不存在的 id 不应报错。

### F4 操作历史（后端）

- `GET /api/tickets/:id/history` → 200，数组，**最新在前**（按 `createdAt DESC, id DESC`）；工单不存在 → 404。
- 条目结构：`{ id, ticketId, action, fromValue, toValue, actor, createdAt }`，其中 `action ∈ "status_changed" | "tag_added" | "tag_removed"`。
- 写入时机：
  | 触发 | action | fromValue | toValue | actor |
  |---|---|---|---|---|
  | `PATCH /api/tickets/:id` 且 `status` 确实变化 | `status_changed` | 旧状态 | 新状态 | `body.actor`，缺省 `"system"` |
  | `PATCH /api/tickets/:id` 但 `status` 没变 | 不写 | | | |
  | `POST /api/tickets/:id/tags` 新挂 | `tag_added` | `null` | 标签名 | `body.actor`，缺省 `"system"` |
  | `DELETE /api/tickets/:id/tags/:tagId` 实际解除 | `tag_removed` | 标签名 | `null` | 查询参数 `actor`，缺省 `"system"` |
  | `POST /api/tickets/bulk-status` 中确实变化的工单 | `status_changed` | 旧状态 | 新状态 | `body.actor`，缺省 `"batch"` |
  | 重复挂同一标签 / 解除未挂接的标签 | 不写 | | | |
- 历史只追加：删除标签、删除工单（工单被删时随级联删除即可）之外的历史记录不能被改写。
- `GET /api/tickets/:id` 的详情响应必须包含 `history` 数组（与 `/history` 相同顺序）。
- `PATCH /api/tickets/:id` 现在还应接受可选字段 `actor`（字符串，用于历史记录；字段不存在时缺省 `"system"`）。若提供了 `actor` 则必须是合法字符串（trim 后 1–60 字），否则 400——即使本次请求并没有改变状态。
- 其余带 `actor` 的入口（`POST /api/tickets/:id/tags` 的 body、`DELETE /api/tickets/:id/tags/:tagId?actor=` 的查询参数、`POST /api/tickets/bulk-status` 的 body）适用同一规则：**字段不存在** → 用该处缺省值；**提供** → 必须 trim 后 1–60 字，否则 400。

### F5 前端（Angular）

列表页 `/tickets`：

1. **标签筛选条**：渲染全部标签（来自 `GET /api/tags`），容器 `data-testid="tag-filter"`；每个标签是一个按钮，`data-testid="tag-chip-<name>"`，`aria-pressed="true|false"` 表示是否选中。
   - 点击选中该标签；再次点击取消；**单选**（点另一个标签则切换为那个标签）。
   - 标签、搜索、状态任意一个变化时，`page` 重置为 1，并带着 `tag` 参数重新请求 `GET /api/tickets`。
2. **多选 + 批量改状态**：
   - 表格每行一个复选框 `data-testid="ticket-select-<id>"`；表头全选 `data-testid="select-all"`；
   - 工具栏：目标状态下拉 `data-testid="bulk-status-select"`（选项为三个状态）、按钮 `data-testid="bulk-apply"`（没有选中任何行时 `disabled`）、结果显示 `data-testid="bulk-result"`；
   - 点击「批量改状态」→ `POST /api/tickets/bulk-status`（`{ ids, status }`）；成功后：
     - `bulk-result` 的文字包含 `已更新 <updated 数量> 条`；
     - 清空选择；
     - 重新加载列表。
   - **当前页选择模式**：已选项只对当前页有效——翻页（上一页 / 下一页）或任一筛选变化（搜索框、状态筛选、标签切换）时，**清空已选项**（已选数量归 0、`bulk-apply` 变回 `disabled`）。
3. **撤销上一次批量操作**：按钮 `data-testid="bulk-undo"`（没有可撤销内容时 `disabled`）。点击后把上一次 `updated` 的工单**改回改前的状态**（再次调用 `POST /api/tickets/bulk-status`），`bulk-result` 的文字包含 `已撤销`，并刷新列表。若上一次 `updated` 的工单原本处于**不同状态**，撤销时必须分别改回各自的原状态（可以分多次 `bulk-status` 调用）。
4. 既有能力保持：搜索、状态筛选、分页、进入详情。

详情页 `/tickets/:id`：

1. **标签区**：容器 `data-testid="tag-list"`；当前工单的每个标签显示名称与移除按钮 `data-testid="tag-remove-<name>"`（点击 → `DELETE /api/tickets/:id/tags/:tagId`）。
2. **添加标签**：下拉 `data-testid="tag-add-select"`（选项为 `GET /api/tags` 的全部标签）+ 按钮 `data-testid="tag-add-button"`（未选标签时 `disabled`），点击 → `POST /api/tickets/:id/tags`（body `{ tagId }`，`tagId` 为数字）。
3. **操作历史**：容器 `data-testid="history-list"`，每条记录一个元素 `data-testid="history-item"`，显示 `action`、`fromValue → toValue`、`actor`、时间。
4. 既有能力保持：修改状态、评论列表、添加评论。

> 上述 `data-testid` / `aria-label` 是验收脚本的**契约**，请原样保留（可以在其内部自由组织样式与结构）。

### 性能护栏

`GET /api/tickets?tag=<tag>&status=<status>&pageSize=10` 在本机连续 20 次请求的 **p95 延迟需 < 500 ms**（同步 SQLite 查询即可满足；不要用 N+1 查询拖慢）。

## 4. 验收标准（逐条）

1. **题目/工作区完整**：本仓库随附的 `workspace/` 是**初始解题状态**（只含既有功能，不含 F1–F5 的任何实现）；解题者在 `workspace/` 内实现 F1–F5 后，需使全部新增功能用例通过——把本仓库的参考解 `reference-solution/patches/`（`backend.patch` + `frontend.patch`）应用到 `workspace/` 之后即达到该状态（REG 与新增功能用例全部通过），可作为实现参考。目录结构、依赖锁文件（`package-lock.json`）与运行说明保持可用。
2. **环境可独立启动并稳定复现**：后端 `npm run build && node dist/main.js` 可启动（`PORT`、`DB_PATH` 环境变量可覆盖默认值）；前端 `npm run build` 成功；种子数据可复现。
3. **verifier 覆盖功能与回归**：见 `verifier/`（独立编写的验收脚本，见下）。
4. **不完整实现 / 规避测试不通过；不同正确实现均通过**：
   - verifier 只通过 HTTP 与 DOM 断言对外契约，不读内部实现、不查数据库表结构，因此存储方式（独立标签表 / JSON 列）、历史写入位置（service / 拦截器）等不同实现都可以通过；
   - 只完成部分功能（例如只有标签、没有批量改状态）会有对应的 NEW 用例失败，不能通过；
   - 改动/删除既有测试、或把响应写死成测试里的固定值，会在其它用例（随机化的 id、新创建的工单、回归用例）上失败；
   - 既有单元测试（`backend/src/tickets/tickets.service.spec.ts` 的 3 条、`frontend/src/app/app.spec.ts` 的 2 条）必须保留并通过；**可以新增自己的单元测试**（新增的测试同样必须通过，不影响验收通过）。
5. **来源与授权**：全部代码与数据原创，仅使用公开 npm 依赖（许可证见 `NOTICE`/`sources.md`）；无真实数据、个人隐私或凭证；授权覆盖 AI 模型训练与评测并允许改写加工。

## 5. 运行方式

> 运行环境：Node.js `^22.12.0 || >=24.0.0`（两个 `package.json` 的 `engines` 已声明；本次验证环境为 v24.24.0 / npm 11.21.3 / Windows 11 x64）。

```bash
# 后端（目录 workspace/backend）
npm ci
npm run build
PORT=3000 DB_PATH=./data/tickets.sqlite node dist/main.js   # 或 npm run start:prod
npm test                                                     # 既有单元测试（vitest）

# 前端（目录 workspace/frontend）
npm ci
npm run build                                                # ng build
npx ng test --watch=false                                    # 既有组件测试（vitest + jsdom）
npm start                                                    # ng serve（/api 通过 proxy.conf.json 转发到 3000）

# 验收脚本（目录 verifier，见 verifier/README.md）
node verifier/run.mjs --mode baseline --target workspace     # 初始 workspace：REG 全过，NEW 全挂
node verifier/run.mjs --mode solution --target workspace     # 参考解：全部通过
```

## 6. 范围之外（不要做）

- 不改动既有接口的既有行为/字段名；不改种子数据；
- 不做登录/权限、评论编辑删除、附件、通知、多语言；
- 不做视觉设计、移动端适配；
- 不引入新的运行时服务（数据库、Redis、Docker 等）；只用 SQLite 本地文件。
