# Reference solution（参考解）

本目录给出「工单管理系统 —— 标签体系 + 组合筛选 + 批量改状态与操作历史」的参考实现。参考解以 **unified diff 补丁** 的形式给出，直接作用在 `workspace/` 的初始代码上；打好补丁后，`verifier --mode solution` 全部通过（29/29）。

## 文件

| 文件 | 内容 |
|---|---|
| `patches/backend.patch` | 后端（NestJS）补丁：标签表 / 关联表 / 历史表、标签接口、`tag` 组合筛选、`bulk-status`、历史、`actor` 字段与入参校验 |
| `patches/frontend.patch` | 前端（Angular）补丁：标签筛选条、当前页多选与批量改状态 / 混合原状态撤销、详情页标签编辑与历史时间线 |
| `apply.mjs` | 一键把两个补丁打到目标 workspace 上（用 `git apply` 作为补丁工具） |

## 应用方式（在仓库根目录执行）

```bash
# 一键应用（默认作用于 ./workspace，等价于 --target workspace）
node reference-solution/apply.mjs
node reference-solution/apply.mjs --target workspace

# 手动应用（两条命令，顺序不限；在仓库根目录执行）
git apply -p2 --directory=workspace --ignore-whitespace reference-solution/patches/backend.patch
git apply -p2 --directory=workspace --ignore-whitespace reference-solution/patches/frontend.patch

# 撤销（如仓库是 git 仓库）
git checkout -- workspace && git clean -fd workspace
```

> 说明：补丁路径以 `workspace/` 开头，所以从仓库根目录用 `git apply -p2 --directory=workspace` 应用；`apply.mjs` 在目标目录的父目录执行等价的 `git apply`，不要求目标目录本身是 git 仓库。
> 补丁可直接用 `git apply --check -p2 --directory=workspace …` 预检；应用后无需改 `package.json`（没有新增依赖）。

## 应用后的验证

```bash
cd workspace/backend  && npm ci && npm run build && cd ../..
cd workspace/frontend && npm ci && cd ../..
node verifier/run.mjs --mode solution --target workspace      # 期望：29/29 通过，退出码 0
```

## 改动清单

### 后端（`workspace/backend/src`）

| 文件 | 变更 |
|---|---|
| `db/schema.ts` | 新增表 `tags`（`name` 唯一，`COLLATE NOCASE`）、`ticket_tags`（多对多 + 级联删除）、`ticket_history`（动作/from/to/actor/时间）；加索引 |
| `tickets/tickets.types.ts` | 新增 `TagDto`、`TagWithCountDto`、`HistoryEntryDto`、`HistoryAction`、`BulkStatusResponse`；`TicketDto` 加 `tags`；`TicketDetailDto` 加 `history` |
| `tickets/tickets.service.ts` | `list()` 支持 `tag` 组合筛选并批量加载 tags（无 N+1）；`findOne()` 带 `tags`/`history`；`update()` 状态变化时写历史（事务）且**任何 PATCH 都会先校验 `actor`**；`createTag` 仅当 `color` 字段**不存在**时取缺省，其余一律走 `#rrggbb` 校验；`validateActor` 仅当 `actor` **不存在**时取缺省，提供则必须 trim 后 1–60 字；`addTagToTicket`/`removeTagFromTicket`（幂等 + 历史）；`history()`；`bulkStatus()`（校验 + 去重 + 单事务原子 + 历史 + `updatedAt`）|
| `tickets/tickets.controller.ts` | 新增路由：`POST /tickets/bulk-status`、`GET /tickets/:id/history`、`POST /tickets/:id/tags`、`DELETE /tickets/:id/tags/:tagId` |
| `tickets/tags.controller.ts` | 新增：`/api/tags` 的 `GET` / `POST` / `DELETE /:id` |
| `tickets/tickets.module.ts` | 注册 `TagsController` |

### 前端（`workspace/frontend/src/app`）

| 文件 | 变更 |
|---|---|
| `models.ts` | 新增 `Tag`、`HistoryEntry`、`HistoryAction`、`BulkStatusResponse`；`Ticket.tags`、`TicketDetail.history` |
| `api.service.ts` | `listTickets({ tag })`；`listTags`、`addTagToTicket`、`removeTagFromTicket`、`bulkStatus`；`TicketPatch.actor` |
| `ticket-list/ticket-list.ts` | 标签筛选条（`tag-filter` / `tag-chip-<name>`，单选切换、页码重置）；行选择（`ticket-select-<id>`、`select-all`）；批量工具栏（`bulk-status-select`、`bulk-apply`、`bulk-result`、`bulk-undo`）；**当前页选择模式**：翻页（上一页/下一页）或任一筛选变化（搜索/状态/标签）时 `clearSelection()` 清空已选项；撤销按原状态分组（混合原状态时分别发 `bulk-status`） |
| `ticket-detail/ticket-detail.ts` | 标签区（`tag-list`、`tag-remove-<name>`）、添加标签（`tag-add-select`、`tag-add-button`）、历史时间线（`history-list`、`history-item`） |

## 设计要点（与验收标准的对应）

- **只以对外契约实现**：所有验收断言只看 HTTP 状态码 / JSON / DOM，因此参考解里选择「独立 tags / ticket_tags / ticket_history 表」只是其中一种正确实现；用 JSON 列存标签、用触发器或拦截器写历史同样可以通过。
- **原子性**：`bulk-status` 整体在一个 SQLite 事务内完成，校验失败（400）在事务开始前完成，不会产生部分更新。
- **幂等**：重复挂标签 / 解除未挂接的标签都不产生新历史条目；`DELETE /api/tags/:id` 对工单标签做级联删除。
- **入参校验（第二轮整改补充）**：
  - `color`：仅字段不存在时取缺省 `#64748b`；`''` / `null` / 非字符串 / 不匹配 `^#[0-9a-fA-F]{6}$` 一律 400；合法值返回小写；
  - `actor`：仅字段不存在时取缺省值（PATCH/tags 默认 `system`，bulk-status 默认 `batch`）；提供则必须是字符串且 trim 后长度 1–60，否则 400（`''`、空白、`null`、数字、超长均 400）；PATCH 即使不改变状态也会校验 `actor`；
  - 规则与 `TASK.md` 一致。
- **顺序**：历史按 `created_at DESC, id DESC`；标签按 `name COLLATE NOCASE ASC`；列表按 `created_at DESC, id DESC`（与初始版本一致）。`bulk-status` 的结果数组顺序不作要求（实现按输入顺序返回）。
- **无新增依赖**：只用了已有的 `better-sqlite3` 和 Angular 内置 API。
