# ticket-board-frontend（Angular 21）

初始 workspace 的前端：工单列表页（搜索 / 状态筛选 / 分页）与详情页（状态修改 / 评论）。

## 命令

```bash
npm ci
npm start                    # ng serve（http://localhost:4200）；/api 由 proxy.conf.json 转发到 http://localhost:3000
npm run build                # ng build
npx ng test --watch=false    # 单元测试（@angular/build:unit-test → vitest + jsdom）
```

## 结构

```
src/app/
  app.ts, app.html, app.css, app.config.ts, app.routes.ts   # 壳 + 路由（/tickets, /tickets/:id）
  models.ts          # 类型 + 中文标签
  api.service.ts     # TicketApiService（HttpClient）
  ticket-list/       # 列表页（搜索、状态筛选、分页）
  ticket-detail/     # 详情页（状态修改、评论）
  app.spec.ts        # 壳测试
src/styles.css
proxy.conf.json      # 开发代理 /api → http://localhost:3000
```

完整的任务需求与新功能契约见仓库根目录 `../TASK.md`（包括必须保留的 `aria-label` / `data-testid` 契约）。
