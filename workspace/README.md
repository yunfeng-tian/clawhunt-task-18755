# workspace（初始工程）

「迷你工单管理系统」的初始代码：既有功能全部可用，**新功能尚未实现**（请阅读仓库根目录 `../TASK.md`）。

- `backend/`：NestJS 12 + better-sqlite3（SQLite）后端，全局路由前缀 `/api`；
- `frontend/`：Angular 21（standalone + signals + HttpClient）前端，两个页面：`/tickets` 列表、`/tickets/:id` 详情。

## 环境

- Node.js `^22.12.0 || >=24.0.0`（两个 `package.json` 的 `engines` 已声明；本次验证环境为 Node v24.14.1 / npm 11.11.0）；
- 无外部服务：SQLite 本地文件（`better-sqlite3`），不需要数据库服务或网络。

## 运行

```bash
# 后端
cd backend
npm ci
npm run build
node dist/main.js                 # 默认端口 3000，数据库 ./data/tickets.sqlite（首次启动自动建表 + 写入 60 条种子工单）
#   PORT=3100 DB_PATH=/tmp/x.sqlite node dist/main.js   # 可覆盖端口与数据库文件
npm run start                     # 或用 nest start（开发模式）
npm test                          # 既有单元测试（vitest）

# 前端（开发）
cd frontend
npm ci
npm start                         # ng serve，http://localhost:4200；/api 经 proxy.conf.json 转发到 http://localhost:3000
npm run build                     # ng build 生产构建
npx ng test --watch=false         # 既有组件测试（vitest + jsdom）
```

## 目录速览

```
backend/src/
  main.ts                     启动入口（setGlobalPrefix('api')、enableCors、PORT）
  app.module.ts               根模块（DbModule + TicketsModule + HealthController）
  health.controller.ts        GET /api/health
  db/
    db.module.ts, database.service.ts   打开 SQLite（DB_PATH）、执行 SCHEMA_SQL、seedIfEmpty
    schema.ts                 表结构（tickets, comments）+ 固定种子数据（60 条）
  tickets/
    tickets.module.ts
    tickets.controller.ts     REST 路由
    tickets.service.ts        查询/创建/更新/删除/评论 + 校验
    tickets.types.ts          DTO 类型
    tickets.service.spec.ts   既有单元测试（vitest）
frontend/src/app/
  app.ts / app.html / app.routes.ts / app.config.ts   壳与路由（/tickets, /tickets/:id）
  models.ts                   接口类型 + 状态中文标签
  api.service.ts              TicketApiService（/api/tickets, /api/tickets/:id, comments, assignees）
  ticket-list/ticket-list.ts  列表页（搜索、状态筛选、分页、进入详情）
  ticket-detail/ticket-detail.ts  详情页（状态修改、评论列表、添加评论）
  app.spec.ts                 既有壳测试
```
