# FORMA AI Sales: foundation release

**Status: backend core only.** This is a partial build, handed over as it stands. The web app, products and inventory,
the WhatsApp inbox, the AI provider settings (API keys) and the WhatsApp account settings are **not built**. See
[`docs/STATUS.md`](docs/STATUS.md) for the exact list of what exists and what does not.

## What works (tested)

* **Database**: 40 Prisma models and 2 SQL migrations. Every tenant table has PostgreSQL row level security (RLS, forced),
  so one business can never read another business's rows, even if application code forgets a filter. The API refuses to
  start if its database role could bypass RLS.
* **Sign-in and security**: Argon2id passwords, server-side sessions in an HttpOnly cookie, CSRF token, Origin check,
  sign-in lockout and rate limiting, TOTP two-step verification with recovery codes (required for Super Admin, Business
  Owner and Developer), role-based permissions, audit log writing, encrypted-secret helper (AES-256-GCM).
* **Shared package** (`packages/shared`): roles, permissions, validation schemas and response types for every planned
  screen, including the AI connections (several keys, one per module) and WhatsApp accounts (several numbers) settings.
  Only the types and schemas exist; the endpoints and screens that use them do not.
* **Demo data**: two demo businesses with staff accounts.
* **Tests**: 96 pass (34 shared, 62 API: sign-in/MFA, tenant isolation, startup guard, seed).

## Requirements

Node 22+, pnpm 10 (`corepack enable`), and `redis-server` on your PATH (the tests start their own throwaway Redis).
Docker and PostgreSQL are not needed for development or tests: the test and dev database is PGlite (PostgreSQL running
inside Node).

## Run the tests

```bash
pnpm install
pnpm test          # shared + API
pnpm typecheck
```

If `apps/api/src/generated` is ever missing (for example after a fresh git clone), run `pnpm db:generate`.

## Run the API without Docker

```bash
cp .env.example .env     # then fill SESSION_SECRET and APP_ENCRYPTION_KEY (the commands are in the file)

redis-server                                             # terminal 1
pnpm stack:pglite --seed                                 # terminal 2: dev database with demo data; prints three settings
# terminal 3: in .env replace the DATABASE_URL and DB_POOL_MAX lines with the printed ones and uncomment DB_SET_ROLE, then
pnpm dev
curl http://localhost:4000/api/health
```

Demo accounts (development only, the seed refuses to run in production), password `Forma-Demo-2026!`:
`admin@forma.demo` (platform admin), `owner@lankathreads.demo`, `developer@lankathreads.demo`,
`support@lankathreads.demo`, `packing@lankathreads.demo`, `delivery@lankathreads.demo`, `owner@islandgadgets.demo`,
`support@islandgadgets.demo`, `packing@islandgadgets.demo`. Owners, developers and the platform admin must set up an
authenticator app at first sign-in. There is no screen for it yet; the API routes are `POST /api/auth/login`,
`/api/auth/mfa/setup`, `/api/auth/mfa/enable`, `/api/auth/mfa/verify` (see `apps/api/src/auth/auth.controller.ts`).

## Real PostgreSQL (production)

1. Create a database and an owner role that can create tables. Run the migrations as the owner:
   `MIGRATE_DATABASE_URL=… pnpm db:migrate`.
2. The security migration creates the role `forma_app` as NOLOGIN. Give it a login and password
   (`ALTER ROLE forma_app LOGIN PASSWORD '…'`) and use it in `DATABASE_URL`. Do not use a superuser: the API will not
   start.
3. The migrations were produced by `apps/api/scripts/gen-migration.ts` because Prisma's migration engine could not be
   downloaded in the build environment. After any change to `schema.prisma`, run `pnpm --filter @forma/api db:sql` to
   regenerate them, and run `pnpm --filter @forma/api db:drift` once against a migrated database to confirm the SQL and
   the schema agree. That check has not been run yet.

## Security notes

* API keys (AI providers, WhatsApp) must never be pasted into chat, code, `.env.example` or commits. The design stores them
  encrypted and write-only, but the Settings screens that would take them are not built, so keys currently have nowhere
  to be entered. A Meta Muse key that was pasted into the chat during this work was never saved to any file here; treat it as
  exposed and generate a new one before use.
* Keep `SESSION_SECRET` and `APP_ENCRYPTION_KEY` private and backed up. Losing the encryption key makes stored credentials
  and MFA secrets unreadable.

## Folder map

| Path | Contents |
| --- | --- |
| `packages/shared` | Roles, permissions, zod schemas, response types, realtime event types |
| `apps/api` | NestJS API: `src/auth`, `src/prisma`, `src/audit`, `src/realtime`, `src/health`, `prisma/` (schema + migrations), `scripts/` (migration generator, seed, dev database), `test/` |
| `apps/api/src/{products,inventory,customers,dashboard,staff,platform,settings,audit-logs,storage,ai,conversations,whatsapp}` | Empty module shells only |
| `apps/web` | Placeholder (not built) |
| `docs/api-contract.md` | The plan for the remaining modules: endpoints, rules, ownership, test patterns |
| `docs/ai-providers.md` | Notes on the Meta Muse API taken from its documentation (not tested with a key) |
| `docs/STATUS.md` | What is done, what is not, what was not verified |
