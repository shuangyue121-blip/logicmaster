# Cloudflare Multi-tenant Skeleton

This folder is a migration-ready API skeleton for:

- Cloudflare Workers + D1
- Clerk JWT auth
- per-user data isolation with `user_id`

## 1) Install

```bash
cd cloudflare
npm install
```

## 2) Create D1

```bash
npx wrangler d1 create pm-logic-master
```

Copy the generated `database_id` into `wrangler.toml`.

## 3) Apply schema

```bash
npx wrangler d1 execute pm-logic-master --local --file=./schema.sql
```

For remote:

```bash
npx wrangler d1 execute pm-logic-master --remote --file=./schema.sql
```

## 4) Configure Clerk

In `wrangler.toml`:

- `CLERK_ISSUER`: your Clerk issuer URL
- `CLERK_JWKS_URL`: your Clerk JWKS URL

Use `wrangler secret put` for model keys later (DeepSeek/OpenAI), for example:

```bash
npx wrangler secret put LLM_API_KEY
```

## 5) Run

```bash
npm run dev
```

## Isolation Rules

- all tables include `user_id`
- all reads/writes scope by `user_id` from verified token
- API never trusts `user_id` from client payload

## Next Integration Step

Move your existing logic engine from `server/logic.ts` into this worker, then replace the TODO in `POST /api/sessions/:id/messages`.
