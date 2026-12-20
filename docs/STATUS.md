# Feature tracker (honest status, 2026-12-20)

Legend: **Done** = built and covered by automated tests. **Written** = code exists but is not tested. **Schema only** =
database tables and shared types exist, no API and no screen. **Not built** = nothing exists.

> **Update (Step 1 — Web foundation and sign-in screens):** `apps/web` is now built with Next.js 16 App Router,
> Tailwind 4, Radix/cva UI primitives, dark/light theme (`next-themes`), English/Sinhala i18n (`Noto Sans Sinhala` +
> `Inter`), CSRF-aware API client, same-origin `/api/*` rewrite, strict CSP headers, PWA manifest/service worker,
> single-registry sidebar shell, and pages for `/login`, `/mfa-verify`, `/mfa-setup`, `/dashboard`, and `/security`.
> `pnpm --filter @forma/web typecheck` and `next build` pass. Playwright e2e tests (`apps/web/e2e/auth.spec.ts`) and a
> simulated dev mock API (`apps/web/dev/mock-api.mjs`) are written, but Playwright has **not** been executed in this
> environment, and the web app has **not** been run against the live NestJS API here because `redis-server` is not
> installed on this machine. Sinhala copy has not been reviewed by a native speaker.

## The 20 modules in the specification

| # | Module | Status |
| --- | --- | --- |
| 1 | Overview dashboard | Not built (response type defined) |
| 2 | Live WhatsApp inbox | Schema only (conversations, messages, handover tables; realtime gateway is Written) |
| 3 | AI sales agent | Not built (tables and settings schemas exist; no adapter, no tools, no queue) |
| 4 | Customer management | Schema only |
| 5 | Product catalogue | Schema only (price/discount rules written as helpers) |
| 6 | Inventory management | Schema only (non-negative stock, reserved ≤ on-hand and append-only movements are enforced by the database) |
| 7 | Order management | Schema only (order tables, status history) |
| 8 | Packing station | Schema only |
| 9 | Delivery tracking | Schema only (shipments, tracking events) |
| 10 | Returns and exchanges | Schema only |
| 11 | Payments and COD reconciliation | Schema only |
| 12 | AI Training Studio | Schema only |
| 13 | Knowledge base | Schema only |
| 14 | Workflow automation | Schema only |
| 15 | Human handover center | Schema only (the four conversation modes exist as an enum) |
| 16 | Reports and analytics | Not built |
| 17 | Staff and permissions | Roles and permissions are **Done** (6 roles, 27 permissions, enforced on every route); staff management endpoints and screens are Not built |
| 18 | AI provider settings (several API keys, one per module) | Not built: tables for connections, per-module assignment and usage, and the validation schemas exist; there is no endpoint and no screen, so a key cannot be entered anywhere yet |
| 19 | WhatsApp integration settings (several numbers) | Not built: the accounts table, encrypted credential column and validation schemas exist; no endpoint, webhook or screen |
| 20 | Security and audit logs | Core **Done** (below); the audit-log screen and endpoint are Not built |

## Done and tested (96 tests: 34 shared, 62 API)

* Tenant isolation with PostgreSQL row level security on 36 tables, a limited runtime role, and a startup guard that
  refuses a database role able to bypass it.
* Sign-in: Argon2id, server-side sessions (HttpOnly cookie, only a hash stored), CSRF token, Origin check, lockout after
  repeated failures (also for unknown emails and per IP), rate limiting, password change revokes other sessions, session
  list and revoke.
* Two-step verification: TOTP (RFC 6238 test vectors pass, a code cannot be reused), recovery codes, required for Super
  Admin, Business Owner and Developer; a session waiting for the second step can reach only the verification routes.
* Role-based permissions loaded from the database on each request.
* Audit log writing (secret-looking fields are redacted), encrypted secret helper, health endpoint, demo seed.
* A production build (`nest build`) compiles, and the built API started against the dev database and answered health,
  meta, sign-in and error cases.

## Written but not tested

* Socket.IO realtime gateway (cookie authentication, per-tenant rooms, ended-session sweep).

## Not built

* Web app (no screens at all), including login, dashboard, settings and the installable app (PWA).
* Products, inventory, customers, conversations, simulator, AI connections and sales agent, WhatsApp accounts, sender
  and webhook, staff, tenants, audit-log viewer, file storage. Their folders under `apps/api/src` are empty shells.
* Orders, packing, delivery, returns, payments, training studio, knowledge base, automation, reports.
* ER diagram, OpenAPI document, Docker Compose, Dockerfiles, Nginx, backup scripts, security checklist, deployment guide,
  Playwright and load tests.
* Not implemented anywhere: customer data export and deletion, data retention settings.

## Not verified

* **Meta Muse API key**: never tested. The build environment could not reach `api.meta.ai`. The key was never written to
  any file. `docs/ai-providers.md` records what Meta's documentation says; none of it was exercised against the live API.
* **WhatsApp Cloud API, OpenAI, Gemini**: no integration code exists, so nothing was exercised.
* **Real PostgreSQL**: all tests ran on PGlite (PostgreSQL inside Node) with a single connection, so real concurrent
  transactions and lock behaviour were not exercised, and `prisma migrate deploy` was not run. The two migrations were
  generated by a script and have not been compared with Prisma's own diff (`db:drift`).
* **Docker, Nginx, HTTPS**: nothing written, nothing run.

## How to continue

`docs/api-contract.md` is the build plan for the missing modules: who owns which files, the rules every module follows,
the endpoint list with permissions and request/response types, the contracts between conversations, AI and WhatsApp, and
the test patterns. Build order that gives the earliest working product: web shell and sign-in screens, dashboard,
products and inventory, conversations with the simulator, AI connections and the mock/OpenAI-compatible adapters,
WhatsApp accounts, then the sender and webhook.
