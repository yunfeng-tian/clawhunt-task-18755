# 来源与授权说明（Sources & License）

## 1. 原创声明

本仓库中的所有内容均为本次任务**原创编写**，不存在第三方源码拷贝：

- `workspace/backend/src/**`、`workspace/frontend/src/**`：原创代码（NestJS + Angular 工单管理系统）；
- `workspace/backend/src/db/schema.ts` 中的种子数据：**合成数据**（固定的 60 条虚构工单，标题/描述由固定词表拼接，经办人为虚构英文名 alice/bob/carol/dave），不含任何真实生产数据、真实用户数据、个人隐私、凭证或密钥；
- `TASK.md`、`verifier/`、`reference-solution/`、`README.md`、`sources.md`：原创文本与代码；
- 没有引入任何需要授权的素材（图片、音频、视频、数据集、模型权重等）；本仓库不含任何图片/二进制资源（除了 Angular CLI 脚手架自带的默认 favicon 占位文件）。

## 2. 授权

- 本仓库整体以 **MIT License** 授权（见 `LICENSE`，Copyright (c) 2026 ChengYoung）。
- 授权范围覆盖：**AI 模型训练与评测**，并允许改写、再加工、再分发。
- 若需其它许可条款（例如 CC-BY-4.0），可联系作者。

## 3. 依赖（全部为公开 npm 包，版本锁定在 `package-lock.json`）

### 后端（`workspace/backend`）

| 依赖 | 版本 | 许可证 |
|---|---|---|
| @nestjs/common | 12.0.1 | MIT |
| @nestjs/core | 12.0.1 | MIT |
| @nestjs/platform-express | 12.0.1 | MIT |
| better-sqlite3 | 13.2.0 | MIT |
| reflect-metadata | 0.2.2 | Apache-2.0 |
| rxjs | 7.8.2 | Apache-2.0 |
| @nestjs/cli | 12.1.0 | MIT |
| @nestjs/schematics | 12.0.1 | MIT |
| @nestjs/testing | 12.0.1 | MIT |
| @types/better-sqlite3 | 7.6.13 | MIT |
| @types/express | 5.0.3 | MIT |
| @types/node | 24.5.2 | MIT |
| @types/supertest | 6.0.3 | MIT |
| supertest | 7.1.4 | MIT |
| typescript | 6.0.2 | Apache-2.0 |
| vitest | 5.1.2 | MIT |
| vite | 8.0.0 | MIT |

### 前端（`workspace/frontend`）

| 依赖 | 版本（`package.json` 声明） | 许可证 |
|---|---|---|
| @angular/common / compiler / core / forms / platform-browser / router | ^21.2.0 | MIT |
| rxjs | ~7.8.0 | Apache-2.0 |
| tslib | ^2.3.0 | 0BSD |
| @angular/build / cli / compiler-cli | ^21.2.x | MIT |
| jsdom | ^28.0.0 | MIT |
| prettier | ^3.8.1 | MIT |
| typescript | ~5.9.2 | Apache-2.0 |
| vitest | ^4.0.8 | MIT |

> 说明：上表列出的是直接依赖；传递依赖的许可证随 `package-lock.json` 锁定，均来自公开 npm 注册表（默认镜像 `https://registry.npmmirror.com`）。

## 4. 运行环境（验证时使用）

- 操作系统：Windows 11（x64）
- Node.js：v24.14.1（`workspace/backend/package.json` 与 `workspace/frontend/package.json` 的 `engines` 声明为 `^22.12.0 || >=24.0.0`：`better-sqlite3@13.2.0` 要求 Node >=22，Angular CLI 21 要求 `^20.19 || ^22.12 || >=24`）
- npm：11.11.0
- 数据库：SQLite（better-sqlite3 13.2.0 内置版本），单文件，无需外部数据库服务
- 浏览器 / DOM：Angular 单元测试使用 jsdom（无真实浏览器）

## 5. 合规确认

- 无真实生产数据、无个人隐私、无有效凭证/密钥；
- 不包含任何密码、API Key、Token；仓库中未提交任何 `.env` 或凭据文件；
- 依赖均为公开可获取的开源软件，未修改其源码。
