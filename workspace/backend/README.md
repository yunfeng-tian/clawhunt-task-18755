# ticket-board-backend（NestJS 12 + better-sqlite3）

初始 workspace 的后端：工单 CRUD、评论、搜索、状态筛选、分页。所有路由挂在 `/api` 前缀下。

## 命令

```bash
npm ci            # 安装依赖（无外部服务依赖）
npm run build     # nest build → dist/main.js
node dist/main.js # 启动（PORT 默认 3000；DB_PATH 默认 ./data/tickets.sqlite）
npm test          # vitest：既有行为单元测试（3 条）
```

## 既有路由

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `{ status: 'ok' }` |
| GET | `/api/assignees` | 4 个经办人 |
| GET | `/api/tickets?q=&status=&page=&pageSize=` | 列表（`q` 匹配标题/描述，`status` 过滤，分页上限 50） |
| GET | `/api/tickets/:id` | 详情 + `comments` |
| POST | `/api/tickets` | 新建（201） |
| PATCH | `/api/tickets/:id` | 局部更新 |
| DELETE | `/api/tickets/:id` | 删除（204） |
| GET / POST | `/api/tickets/:id/comments` | 评论列表 / 添加评论（201） |

## 目录

```
src/
  main.ts, app.module.ts, health.controller.ts
  db/{db.module.ts, database.service.ts, schema.ts}
  tickets/{tickets.module.ts, tickets.controller.ts, tickets.service.ts, tickets.types.ts, tickets.service.spec.ts}
```

完整的任务需求与新功能契约见仓库根目录 `../TASK.md`。
