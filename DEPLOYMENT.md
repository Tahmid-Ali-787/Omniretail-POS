# OmniRetail SaaS POS ? Deployment / Setup

## What is already done in code
- Public site: `/site` (home/features/pricing/about/contact/privacy/terms/login/register/forgot/reset)
- Shop app: `/app` (session auth, RBAC, server-authoritative checkout, offline queue with idempotency, DB-backed modules)
- Platform admin: `/platform-admin` (tenants, subscriptions, manual payment verification, analytics, settings, audit logs)
- Backend: Express + PostgreSQL + Socket.IO, DB-backed auth/sessions/refresh tokens, tenant isolation, audit logs, migrations, bootstrap script.
- Payment model: manual payment reference + admin verification works now. Real SSLCommerz/bKash/Nagad requires merchant credentials (no fake success).

## Local prerequisites
- Node.js 20+ (you have Node 24)
- PostgreSQL 14+ (local is working)
- A PostgreSQL database (local: `omniretail_pos`)

## 1) Configure environment
Copy `.env.example` to `.env` and set real values.

Required:
- `DATABASE_URL` ? Postgres connection string
- `JWT_ACCESS_SECRET` ? long random secret
- `JWT_REFRESH_SECRET` ? different long random secret
- `CORS_ORIGINS` ? frontend origin(s), comma-separated

Recommended:
- `PUBLIC_BASE_URL` ? backend public URL
- `DB_SSL=true` for Supabase/managed Postgres

## 2) Install & migrate
```powershell
npm install
npm run build
npm run migrate
```

Migrations are idempotent (tracked in `schema_migrations`).

## 3) Create the REAL platform admin / owner account (DO THIS NOW, BEFORE using platform admin)
This is when you create the admin ID/password. Use a real email and a strong password (8+ chars, letter + number; prefer 12+ with symbols).

PowerShell (example):
```powershell
$env:PLATFORM_ADMIN_EMAIL="you@example.com"
$env:PLATFORM_ADMIN_PASSWORD="ChangeThisStrongPassword123!"
$env:PLATFORM_ADMIN_NAME="Your Name"
$env:OWNER_TENANT_ID="11111111-1111-1111-1111-111111111111"  # existing Demo Retail tenant
npm run bootstrap
```

Notes:
- `npm run bootstrap` is safe/idempotent. It creates the user if missing, promotes to `SUPER_ADMIN`, and ensures TENANT_OWNER membership for `OWNER_TENANT_ID`.
- It will NOT overwrite an existing password unless you also set `BOOTSTRAP_RESET_PASSWORD=true`.
- After bootstrap, log in at `/site#/login` with that email/password. You can switch context between Platform Admin and the shop.

## 4) Run locally
```powershell
npm run dev
# open http://localhost:3000/site
```

Health check: `GET /health` (also `/api/v1/health`).

## 5) Production deployment (target)
### Database: Supabase Postgres
- Create Supabase project.
- Use the Supabase Postgres connection string as `DATABASE_URL`.
- Set `DB_SSL=true`.
- Run migrations from a trusted machine/CI:
  ```powershell
  $env:DATABASE_URL="postgres://..."
  $env:DB_SSL="true"
  npm run migrate
  npm run bootstrap   # with PLATFORM_ADMIN_* env vars set
  ```

### Backend: Render (Web Service)
- Root: this repo
- Build: `npm install && npm run build`
- Start: `npm run start`
- Env vars: `NODE_ENV=production`, `PORT` (Render provides), `DATABASE_URL`, `DB_SSL=true`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS=https://your-vercel-domain`, `PUBLIC_BASE_URL=https://your-render-service.onrender.com`
- Health check path: `/health`

### Frontend: Vercel
This project currently serves the frontend from the same Express server (`public/`). Two options:
1. **Simplest (recommended now):** deploy backend on Render and use the Render URL for both API + UI (no separate Vercel build needed).
2. **Split frontend to Vercel:** host `public/` as static on Vercel and point API calls to Render. Requires setting a frontend API base (currently same-origin `/api/v1`) and CORS config. Do this only if you want separate domains.

## 6) Payment gateways (real credentials required)
- Do NOT enable real gateway calls without merchant credentials.
- Current safe flow: shop submits manual payment reference -> platform admin verifies/rejects -> subscription activates.
- To enable SSLCommerz/bKash/Nagad: add gateway credentials/webhook secrets as env vars and implement provider-specific verify/webhook handlers (not faked).

## 7) Backups / rollback
- Before production changes: `pg_dump` backup.
- Rollback: restore DB dump + redeploy previous build.
- Migrations are additive; no destructive migration was added.

## 8) Manual smoke test checklist
- Register new shop -> lands in shop app.
- Login/logout/refresh.
- Create product/branch/customer.
- POS checkout (cash/card) -> order appears, dashboard updates.
- Discount above cashier limit -> manager PIN approval required.
- Offline: queue sale, reconnect, sync (no duplicate on retry).
- Billing: submit manual payment reference; platform admin verifies; tenant becomes active.
- Platform admin: suspend/reactivate tenant, audit logs visible.
