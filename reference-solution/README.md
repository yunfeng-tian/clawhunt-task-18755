# Reference solution（参考解）

本目录给出「工单管理系统 —— 标签体系 + 组合筛选 + 批量改状态与操作历史」的参考实现。参考解以 **unified diff 补丁** 的形式给出，直接作用在 `workspace/` 的初始代码上；打好补丁后，`verifier --mode solution` 全部通过。

## 文件

| 文件 | 内容 |
|---|---|
| `patches/backend.patch` | 后端（NestJS）补丁：标签表 / 关联表 / 历史表、标签接口、`tag` 组合筛选、`bulk-status`、历史、`actor` 字段 |
| `patches/frontend.patch` | 前端（Angular）补丁：标签筛选条、多选与批量改状态 / 撤销、详情页标签编辑与历史时间线 |
| `apply.mjs` | 一键把两个补丁打到目标 workspace 上（`git apply -p2`） |

## 应用方式

```bash
# 在仓库根目录（含 workspace/ 的目录）执行：
node reference-solution/apply.mjs                    # 默认作用于 ./workspace
node reference-solution/apply.mjs --target /path/to/workspace

# 或者手动：
cd /path/to/workspace && git apply -p2 ../reference-solution/patches/backend.patch
cd /path/to/workspace && git apply -p2 ../reference-solution/patches/frontend.patch
```

补丁可直接用 `git apply --check -p2` 预检；应用后无需改 `package.json`（没有新增依赖）。

## 改动清单

### 后端（`workspace/backend/src`）

| 文件 | 变更 |
|---|---|
| `db/schema.ts` | 新增表 `tags`（`name` 唯一，`COLLATE NOCASE`）、`ticket_tags`（多对多 + 级联删除）、`ticket_history`（动作/from/to/actor/时间）；加索引 |
| `tickets/tickets.types.ts` | 新增 `TagDto`、`TagWithCountDto`、`HistoryEntryDto`、`HistoryAction`、`BulkStatusResponse`；`TicketDto` 加 `tags`；`TicketDetailDto` 加 `history` |
| `tickets/tickets.service.ts` | `list()` 支持 `tag` 组合筛选并批量加载 tags（无 N+1）；`findOne()` 带 `tags`/`history`；`update()` 状态变化时写历史（事务）；`createTag/listTags/deleteTag`；`addTagToTicket/removeTagFromTicket`（幂等 + 历史）；`history()`；`bulkStatus()`（校验 + 去重 + 单事务原子 + 历史 + `updatedAt`）；若干校验 helper |
| `tickets/tickets.controller.ts` | 新增路由：`POST /tickets/bulk-status`、`GET /tickets/:id/history`、`POST /tickets/:id/tags`、`DELETE /tickets/:id/tags/:tagId` |
| `tickets/tags.controller.ts` | 新增：`/api/tags` 的 `GET` / `POST` / `DELETE /:id` |
| `tickets/tickets.module.ts` | 注册 `TagsController` |

### 前端（`workspace/frontend/src/app`）

| 文件 | 变更 |
|---|---|
| `models.ts` | 新增 `Tag`、`HistoryEntry`、`HistoryAction`、`BulkStatusResponse`；`Ticket.tags`、`TicketDetail.history` |
| `api.service.ts` | `listTickets({ tag })`；`listTags`、`addTagToTicket`、`removeTagFromTicket`、`bulkStatus`；`TicketPatch.actor` |
| `ticket-list/ticket-list.ts` | 标签筛选条（`tag-filter` / `tag-chip-<name>`，单选切换、页码重置）；行选择（`ticket-select-<id>`、`select-all`）；批量工具栏（`bulk-status-select`、`bulk-apply`、`bulk-result`、`bulk-undo`）与撤销逻辑 |
| `ticket-detail/ticket-detail.ts` | 标签区（`tag-list`、`tag-remove-<name>`）、添加标签（`tag-add-select`、`tag-add-button`）、历史时间线（`history-list`、`history-item`） |

## 设计要点（与验收标准的对应）

- **只以对外契约实现**：所有验收断言只看 HTTP 状态码 / JSON / DOM，因此参考解里选择「独立 tags / ticket_tags / ticket_history 表」只是其中一种正确实现；用 JSON 列存标签、用触发器或拦截器写历史同样可以通过。
- **原子性**：`bulk-status` 整体在一个 SQLite 事务内完成，校验失败（400）在事务开始前完成，不会产生部分更新。
- **幂等**：重复挂标签 / 解除未挂接的标签都不产生新历史条目；`DELETE /api/tags/:id` 对工单标签做级联删除。
- **顺序**：历史按 `created_at DESC, id DESC`；标签按 `name COLLATE NOCASE ASC`；列表按 `created_at DESC, id DESC`（与初始版本一致）。
- **无新增依赖**：只用了已有的 `better-sqlite3` 和 Angular 内置 API。
