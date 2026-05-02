# PM Logic Master

面向初级产品经理的需求深挖测试版。它通过“四步法”对话引导需求分析，并把每次任务和诊断报告写入 SQLite，累计成长轨迹。

## 功能

- 挑战模式：默认按四步法追问
- 托底模式：用户点击“求助”或连续说不确定时提供逻辑支架
- SQLite 持久化：保存任务、消息、报告
- 成长观察：统计累计任务数、平均进度和高频卡点
- OpenAI/DeepSeek 兼容：通过 OpenAI 兼容接口切换模型供应商
- 未配置 API Key 时自动使用本地 mock 逻辑

## 启动

```bash
npm install
npm run dev
```

前端默认运行在 `http://localhost:5173`，后端 API 在 `http://localhost:3001`。

## Supabase 登录与数据隔离

需要配置以下环境变量（前后端共用）：

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

> 后端使用 `SUPABASE_SERVICE_ROLE_KEY` 读写业务表；前端使用 `VITE_SUPABASE_ANON_KEY` 做登录。

如果要接 OpenAI / DeepSeek：

1. 复制 `.env.example` 为 `.env`
2. 写入：
   - `LLM_API_KEY=<你的key>`
   - `LLM_MODEL=gpt-4.1-mini`（或你要用的 OpenAI 模型）
3. 重新执行 `npm run dev`

如果要接 DeepSeek（推荐）：

1. 复制 `.env.example` 为 `.env`
2. 写入：
   - `LLM_API_KEY=<你的DeepSeek key>`
   - `LLM_BASE_URL=https://api.deepseek.com/v1`
   - `LLM_MODEL=deepseek-chat`（或 `deepseek-reasoner`）
3. 重新执行 `npm run dev`

## 数据

SQLite 文件默认保存在 `data/logicmaster.db`。

## Cloudflare 部署骨架

已提供 `cloudflare/` 目录（Clerk + Workers + D1 + user_id 数据隔离示例）。

迁移说明见：`cloudflare/README.md`。

## Vercel 部署

当前仓库已兼容 Vercel（前端静态 + `/api/*` Serverless）。

在 Vercel 项目中配置这些环境变量：

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `LLM_API_KEY`
- `LLM_BASE_URL`（DeepSeek: `https://api.deepseek.com/v1`）
- `LLM_MODEL`（例如 `deepseek-chat`）
