# FORMA build contract

Internal document for building the modules side by side. It says who owns what, the rules every module follows, the
endpoints, and how to test. The wire format itself (request schemas, response DTOs, realtime events, roles and
permissions) lives in `packages/shared/src` and is the single source of truth for both the API and the web app.

Read, in this order: this file → `packages/shared/src/{constants,schemas,dto,events}.ts` → `apps/api/prisma/schema.prisma`
→ the foundation code listed in §3 (skim; it is small and commented).

## 1. Product rules that apply to every module

* **Multi-tenant.** Every business ("tenant") only ever sees its own data. Isolation is enforced by PostgreSQL row level
  security (RLS); the application also names `tenantId` explicitly in queries (belt and braces).
* **Nothing fake without a label.** The spec forbids non-functional buttons and misleading placeholders. Anything
  simulated (Mock AI provider, simulated WhatsApp customer, simulated delivery) must say so in its API output and in
  the UI. Features that are planned but not built are not wired to anything and are shown as "coming later".
* **Secrets never leave the server.** API keys, WhatsApp tokens and app secrets are stored encrypted
  (`CryptoService`, AES-256-GCM with AAD), never returned by any endpoint (DTOs only say whether one is set), never
  logged, never placed in audit metadata, never put in test fixtures that look real.
* **The backend is the source of truth for prices, stock and totals.** The AI never computes them; it calls tools that
  read them from the database (`common/catalogue-rules.ts`).
* **Money is a decimal string** (`"2450.00"`), never a JS float. **Times are ISO-8601 UTC strings. Ids are UUIDs.**
* **Sinhala / Singlish / English are all normal input.** Never assume ASCII (names, product text, messages).
* **Official APIs only.** WhatsApp through Meta's WhatsApp Cloud API. No scraping, no unofficial libraries. Do not invent
  endpoints, model names or auth methods: if a fact is not in `docs/ai-providers.md`, `docs/whatsapp.md` or the official
  documentation you can fetch, say it is unverified and keep it configurable.

## 2. Ownership (edit only your own paths)

| Area | Owns (create / edit) |
| --- | --- |
| Foundation (done, read-only for everyone) | `packages/shared/**`, `apps/api/prisma/**`, `apps/api/scripts/**` except `scripts/seed/areas/**`, `apps/api/src/{common,config,prisma,redis,audit,auth,realtime,health,channels}/**`, `src/bootstrap.ts`, `src/main.ts`, `src/app.module.ts`, `apps/api/test/{support,db,auth,seed}/**`, `apps/api/test/global-setup.ts`, `vitest.config.mts` |
| Catalogue | `src/{storage,products,inventory}/**`, `test/{storage,products,inventory}/**`, `scripts/seed/areas/10-catalogue.ts` |
| Operations | `src/{customers,dashboard,staff,platform,settings,audit-logs}/**`, `test/{customers,dashboard,staff,platform,settings,audit-logs}/**`, `scripts/seed/areas/05-customers.ts` |
| Conversations | `src/conversations/**`, `test/conversations/**`, `scripts/seed/areas/20-conversations.ts` |
| AI | `src/ai/**`, `test/ai/**`, `docs/ai-providers.md` |
| WhatsApp | `src/whatsapp/**`, `test/whatsapp/**`, `docs/whatsapp.md` |
| Web | `apps/web/**` |

If you need a change in something you do not own (a schema column, a shared DTO, a foundation helper), do not make it.
Work around it inside your own files (a local type next to your code is fine), and list it under "Needs from owner" in
your final report. Do not wait for an answer; carry on.

Other people are editing other modules at the same time. `tsc` errors and failing tests in files you do not own are not
yours: filter them out (`pnpm exec tsc --noEmit 2>&1 | grep -E "src/(your-dir)|test/(your-dir)"`) and move on.

## 3. Foundation you build on (read, do not edit)

* `src/prisma/prisma.service.ts`: `PrismaService.withTenant(tenantId, async (tx) => …)` runs one transaction scoped to a
  tenant. **Inside it use only `tx`** (the test pool has one connection, a second query on `prisma.db` deadlocks).
  `prisma.db` (no tenant context) is only for `tenants`, `users`, `sessions`, `audit_logs`, `webhook_events` and the
  reference tables (`roles`, `permissions`, `role_permissions`); on any other table it sees nothing.
  **Never hold a transaction open across a network call** (AI provider, WhatsApp, S3): read, commit, call out, then write.
* `src/common/decorators.ts`: `@RequirePermission('products:write')`, `@Public()`, `@SkipCsrf()`, `@Auth()` (AuthContext),
  `@TenantId()`. Every route is authenticated by the global `AuthGuard` (session cookie, CSRF header, MFA state, RBAC)
  unless marked `@Public()`. Webhooks are `@Public() @SkipCsrf()` and authenticate by signature instead.
* `src/common/validation.ts`: `@Body(new ZodPipe(schema))`, `@Query(new ZodPipe(schema))`, `@Param('id', ParseUuid)`.
  Use the schemas from `@forma/shared`; if one is missing, define it next to your controller and say so in your report.
* Errors: throw Nest exceptions with the API shape, e.g.
  `new NotFoundException({ statusCode: 404, error: 'not_found', message: 'Product not found' })`,
  `ConflictException` (409 `conflict`), `new HttpException({ statusCode: 422, error: 'unprocessable', message }, 422)`.
  Another business's id answers **404 `not_found`**, never 403. Postgres unique/FK/check violations are mapped to 409/422
  by the global filter, so a CHECK constraint is a valid last line of defence.
* `src/audit/audit.service.ts`: `audit.record(tx, actorOf(auth), { action: 'product.update', entityType: 'product',
  entityId, metadata })` **inside the same transaction as the change**. Audit every create, update, delete, permission
  or credential change, handover, login-relevant event. Metadata never contains secrets (it is also scrubbed).
* `src/common/crypto.service.ts`: `encrypt(plaintext, aad)` / `decrypt(payload, aad)`. Use an AAD that binds the value to
  its row, e.g. `ai-provider:<tenantId>:<id>`.
* `src/realtime/realtime.service.ts`: `realtime.emit(tenantId, event)` with the events in `@forma/shared`
  (`RealtimeEvent`). **Emit after the transaction commits**, never inside it.
* `src/redis/redis.service.ts`: `redis.client` (ioredis) and `redis.connection()` for BullMQ. Prefix every key and queue
  with `forma:`. Workers and queues must be closed in `onApplicationShutdown`, or tests hang.
* `src/common/catalogue-rules.ts`: `moneyStr`, `effectivePrice`, `isDiscountActive`, `availableStock`.
* `src/common/tenant-defaults.ts`: `provisionTenantDefaults(tx, tenantId)` (new businesses get a Mock AI connection).
* `src/channels/channels.types.ts`: the contracts between Conversations, WhatsApp and AI (§5).
* `src/config/env.ts`: the parsed environment (`@Inject(ENV) env: Env`). New settings are added by the owner of the
  foundation; ask in your report.

Module pattern: `x.module.ts` (providers, controllers, exports) + `x.controller.ts` (thin: decorators, pipes, one service
call) + `x.service.ts` (all logic) + `x.mapper.ts` (row → DTO). Replace the empty shell module that is already registered in
`app.module.ts`; keep its class name and file path, and keep what it exports.

## 4. Endpoints (all under `/api`)

Unless stated, requests and responses use the schema/DTO named in `@forma/shared`. List endpoints return
`Paginated<T>` = `{ items, total, page, pageSize }`. All mutating routes need the `x-csrf-token` header (done by the
global guard) and are audited.

### Already implemented (foundation)

`POST /auth/login`, `POST /auth/mfa/verify`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/profile`,
`POST /auth/password`, `POST /auth/mfa/setup|enable|disable`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`,
`POST /auth/sessions/revoke-others`, `GET /health` (public), `GET /meta` (public, `MetaDto`).

### Dashboard, customers, settings, staff, platform, audit (Operations)

| Route | Permission | Body / query → response |
| --- | --- | --- |
| `GET /dashboard` | `dashboard:view` | → `DashboardDto` (counts from the database: open conversations, awaiting human, low stock, products, WhatsApp accounts summary, AI usage today, simulated/real labels) |
| `GET /customers` | `customers:read` | `customerListQuerySchema` → `Paginated<CustomerDto>` |
| `GET /customers/:id` | `customers:read` | → `CustomerDto` |
| `PATCH /customers/:id` | `customers:write` | `customerUpdateSchema` → `CustomerDto` |
| `GET /settings` | any signed-in tenant user | → `TenantSettingsDto` |
| `PATCH /settings` | `settings:manage` | `tenantSettingsUpdateSchema` → `TenantSettingsDto` |
| `GET /staff` | `staff:manage` | → `StaffDto[]` |
| `POST /staff` | `staff:manage` | `staffCreateSchema` (the owner chooses the initial password and hands it over; it is never returned or logged) → `StaffDto`. Email is globally unique (409 `conflict`). |
| `PATCH /staff/:id` | `staff:manage` | `staffUpdateSchema` → `StaffDto`. Deactivating revokes all of the person's sessions (`SessionService.revokeOthers(userId, null)`). Cannot demote or deactivate the last BUSINESS_OWNER, cannot edit yourself into a lockout. Role cannot be SUPER_ADMIN. |
| `POST /staff/:id/reset-password` | `staff:manage` | body `{ password }` validated with `passwordSchema` (define the small schema locally) → `{ ok: true }`; clears lockout, revokes all of the person's sessions. There is no forced change at first sign-in yet (list under Planned). |
| `GET /platform/tenants` | `tenants:manage` | → `Paginated<TenantDto>` |
| `POST /platform/tenants` | `tenants:manage` | `tenantCreateSchema` → `TenantDto` (creates the tenant, its first BUSINESS_OWNER, `provisionTenantDefaults`) |
| `PATCH /platform/tenants/:id` | `tenants:manage` | `tenantUpdateSchema` (status) → `TenantDto`. Suspending revokes that tenant's sessions. |
| `GET /audit-logs` | `audit:read` | `auditListQuerySchema` → `Paginated<AuditLogDto>`; tenant users see only their tenant, the platform operator sees all |

### Catalogue (storage, products, inventory)

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /products` | `products:read` | `productListQuerySchema` → `Paginated<ProductListItemDto>` |
| `POST /products` | `products:write` | `productCreateSchema` (with first variants) → `ProductDto`; creates inventory rows at 0 |
| `GET /products/:id` | `products:read` | → `ProductDto` (variants, media, effective price, availability) |
| `PATCH /products/:id` | `products:write` | `productUpdateSchema` |
| `DELETE /products/:id` | `products:write` | archives (soft); history must survive |
| `POST /products/:id/variants` | `products:write` | `variantCreateSchema` → `VariantDto` |
| `PATCH /variants/:id` | `products:write` | `variantUpdateSchema` |
| `PUT /variants/:id/discount` | `products:write` | `variantDiscountSchema` (an owner-approved discount with optional dates; `null` clears it). The AI may only quote approved discounts. |
| `POST /products/:id/media` | `products:write` | multipart field `file`; images (jpeg/png/webp) and short video (mp4); validate the **content** (magic bytes), not the name or declared type; images re-encoded with `sharp` (strips metadata); size limits from `env.storage`; stored in **private** storage under a random key; → `MediaDto` |
| `DELETE /media/:id` | `products:write` | removes row and object |
| `GET /media/file/:token` | public (signed) | short-lived HMAC-signed token created when a DTO is built; streams the object with correct `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: private` |
| `GET /inventory` | `inventory:read` | `inventoryListQuerySchema` → `Paginated<InventoryRowDto>` |
| `POST /inventory/:variantId/adjust` | `inventory:adjust` | `inventoryAdjustSchema` → `InventoryRowDto`; writes an append-only `inventory_movements` row in the same transaction, serialised per variant (`SELECT … FOR UPDATE`), never below zero (409/422 with a clear message), emits `inventory.low` after commit when available ≤ the low-stock threshold |
| `GET /inventory/:variantId/movements` | `inventory:read` | → `Paginated<InventoryMovementDto>` |

Storage is an interface with a local-disk driver (default, used in tests) and an S3-compatible driver (`@aws-sdk/client-s3`,
path-style option for MinIO). Objects are never public.

### Conversations (and the simulator)

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /conversations` | `conversations:read` | `conversationListQuerySchema` (filters: mode, status, search, unread) → `Paginated<ConversationListItemDto>` |
| `GET /conversations/:id` | `conversations:read` | → `ConversationDetailDto` (customer, notes, handover state, whatsapp account) |
| `GET /conversations/:id/messages` | `conversations:read` | `messageListQuerySchema` (cursor `before`) → `MessagePageDto` |
| `POST /conversations/:id/messages` | `conversations:reply` | `sendMessageSchema` → `MessageDto`. Sets mode HUMAN_ACTIVE if it was AI_ACTIVE/HANDOVER_PENDING (a person speaking takes over). 422 with a clear message when the WhatsApp 24-hour window is closed. |
| `POST /conversations/:id/read` | `conversations:read` | zeroes `unreadCount`; emits `conversation.updated` |
| `POST /conversations/:id/handover/accept` | `conversations:handover` | HANDOVER_PENDING → HUMAN_ACTIVE, assigns the caller |
| `POST /conversations/:id/mode` | `conversations:handover` | `setConversationModeSchema` (`HUMAN_ACTIVE`, `AI_ACTIVE` = resume AI, `AI_PAUSED`) |
| `POST /conversations/:id/notes` | `conversations:handover` | `addNoteSchema` → `NoteDto` |
| `POST /simulator/inbound` | `conversations:simulate` | `simulateInboundSchema` → `SimulateInboundResultDto`. 404 `not_found` when `env.simulatorEnabled` is false. Messages are stored with channel SIMULATED and labelled as such. |

### AI settings and runtime

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /ai/provider-types` | `ai:configure` | → `AiProviderTypeDto[]` (MOCK, OPENAI, META_MUSE, GEMINI, CUSTOM presets: default base URL, how the key is sent, example models, notes, `verified` flag) |
| `GET /ai/connections` | `ai:configure` | → `AiConnectionDto[]` (never the key; `keyLast4` only) |
| `POST /ai/connections` | `ai:configure` | `aiConnectionCreateSchema` (name, provider, apiKey, optional baseUrl, defaultModel) → `AiConnectionDto`. Up to `AI_MAX_CONNECTIONS_PER_TENANT`. |
| `PATCH /ai/connections/:id` | `ai:configure` | `aiConnectionUpdateSchema`; `apiKey` is write-only (omit to keep) |
| `DELETE /ai/connections/:id` | `ai:configure` | 409 while a module still uses it |
| `POST /ai/connections/:id/test` | `ai:configure` | `aiTestSchema` → `AiTestResultDto` (a real minimal request; the failure reason is shown, never the key) |
| `GET /ai/connections/:id/models` | `ai:configure` | → `AiModelsDto` (live `/models` when the provider supports it, else the preset examples marked as such) |
| `GET /ai/modules` | `ai:configure` | → `AiModuleDto[]` (every module in `AI_MODULES` with its assignment and whether the module is implemented yet) |
| `PUT /ai/modules/:module` | `ai:configure` | `aiModuleAssignSchema` (connection + model override + settings) |
| `DELETE /ai/modules/:module` | `ai:configure` | unassigns |
| `GET /ai/usage` | `ai:configure` or `reports:view` | `aiUsageQuerySchema` → `AiUsageDto` |

### WhatsApp

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /whatsapp/accounts` | `whatsapp:configure` | → `WhatsappAccountDto[]` |
| `POST /whatsapp/accounts` | `whatsapp:configure` | `whatsappAccountCreateSchema` → `WhatsappAccountDto` (generates the verify token; returns the webhook URL) |
| `PATCH /whatsapp/accounts/:id` | `whatsapp:configure` | `whatsappAccountUpdateSchema` (credentials write-only; `makeDefault`, `enabled`, `regenerateVerifyToken`) |
| `DELETE /whatsapp/accounts/:id` | `whatsapp:configure` | 409 while conversations use it; disable instead |
| `POST /whatsapp/accounts/:id/test` | `whatsapp:configure` | real `GET` of the phone-number resource on the Graph API → `WhatsappTestResultDto` |
| `GET /webhooks/whatsapp/:tenantId/:accountId` | public | Meta verification handshake |
| `POST /webhooks/whatsapp/:tenantId/:accountId` | public, no CSRF | signature-verified inbound messages and delivery statuses |

## 5. Cross-module contracts (`src/channels/channels.types.ts`)

Abstract classes double as Nest injection tokens. Modules depend on the abstract class, never on each other's files.

| Contract | Implemented by | Used by |
| --- | --- | --- |
| `InboundMessageHandler` (`ingestInbound`, `applyDeliveryStatus`) | Conversations | WhatsApp webhook, simulator |
| `ConversationGateway` (`sendText` incl. `purpose`, `requestHandover`; throws `AiReplyCancelledError` / `WhatsappWindowClosedError`) | Conversations | AI (and Conversations' own reply endpoint) |
| `ChannelSender` (`sendText` → provider message id; `WhatsappWindowClosedError`, `ChannelSendError{retryable}`) | WhatsApp | Conversations |
| `AiReplyScheduler` (`onCustomerMessage`) | AI | Conversations (after the inbound message commits, only for customer messages) |

Each module's shell in `src/<module>/<module>.module.ts` already provides a harmless default so the app boots; the real
module replaces it and keeps `exports`. `ConversationsModule`, `AiModule` and `WhatsappModule` are `@Global()` so no module
has to import another (that would be a cycle). Conversations and AI also depend on each other at the provider level
(Conversations calls `AiReplyScheduler`, AI calls `ConversationGateway`): the **AI side resolves `ConversationGateway`
lazily** with `ModuleRef.get(ConversationGateway, { strict: false })` at call time; Conversations injects
`AiReplyScheduler` normally. In tests, replace the *other* modules' tokens with fakes:
`createTestApp({ override: (b) => b.overrideProvider(ChannelSender).useValue(fake) })`.

Message flow:

1. WhatsApp webhook (or simulator) → `InboundMessageHandler.ingestInbound` → customer + conversation upserted, message
   stored once (`(tenant, externalId)` unique), counters updated, realtime emitted after commit →
   `AiReplyScheduler.onCustomerMessage` (only when the conversation mode is AI_ACTIVE; the AI module re-checks).
2. AI module batches rapid-fire customer messages (per-conversation window, default 4 s), builds context, calls the
   provider with tools, then → `ConversationGateway.sendText({ sender: 'AI', clientMessageId: 'ai-reply:<last inbound message id>' })`.
   If the provider fails, the customer is not left hanging: `requestHandover` with the reason.
3. Conversations stores the outbound message as QUEUED, calls `ChannelSender.sendText` (or marks SIMULATED messages as sent
   locally), updates the status, retries retryable failures with backoff (BullMQ, 3 attempts), emits `message.created` /
   `message.updated`. WhatsApp delivery statuses arrive later via `applyDeliveryStatus` and only move a status forward
   (SENT → DELIVERED → READ; FAILED is terminal unless a later status arrives for a message that was wrongly failed).

## 6. Seeds (demo data for the development stack)

`apps/api/scripts/seed/areas/NN-name.ts` exports `seed: SeedStep` (`{ name, run(ctx) }`) and runs after the two demo
businesses exist (`ctx.tenants`: Lanka Threads, Island Gadgets, with `users` by role). The seed connects as the table
owner; in the in-process test database that is a **superuser, which bypasses RLS**, so **name `tenantId` explicitly in every
`where` and every `data`**, and wrap tenant tables in `ctx.inTenant(tenantId, tx => …)`. Seeds must be safe to run twice and
must not contain real people, real numbers or real keys. Demo customers are fixed so that two areas can share them, and
**either area may create them: upsert by (tenantId, phone)**: Lanka Threads `+94770000101 Nadeesha Rajapaksha (si)`,
`…102 Kavindu Madushan (si)`, `…103 Ishara Gunawardena (en)`, `…104 Tharushi Weerasinghe (si)`, `…105 Roshan de Silva (en)`,
`…106 Sachini Perera (si)`; Island Gadgets `+94770000201 Dinesh Kumara (si)`, `…202 Amaya Jayawardena (en)`,
`…203 Prasad Fonseka (si)`, `…204 Malsha Herath (si)`, `…205 Farhan Cassim (en)`, `…206 Nirosha Dias (si)`. Demo phone numbers use `+94770000xxx`. Everything simulated is
marked (`channel: 'SIMULATED'`, Mock AI). Sinhala and English product names and messages are welcome (Lanka Threads sells
clothing; Island Gadgets sells phone accessories and small electronics).

## 7. Testing

* Vitest, real app, real (in-process PostgreSQL via PGlite) database and a real throwaway Redis started by
  `test/global-setup.ts`. Each `pnpm exec vitest run <path>` starts its own, so several people can run tests at once.
* Helpers: `createTestApp({ env?, override?, listen? })`, `resetDatabase(t)`, `createWorld(t)` (two tenants A and B; users
  `admin` (platform), `ownerA`, `developerA`, `supportA`, `packingA`, `deliveryA`, `ownerB`, `supportB`), `loginAs(t, user)`
  → `TestClient` with `get/post/put/patch/delete` that send the Origin and CSRF headers. Look at `test/auth/auth.test.ts`.
* Typical file: `beforeAll(async () => { t = await createTestApp(); await resetDatabase(t); world = await createWorld(t); })`,
  `afterAll(() => t.close())`.
* Every module's tests must cover: the happy path, validation errors, **permission denied for a role that lacks it**,
  **another tenant's id returns 404 and changes nothing** (use `world.tenantB` data), audit rows written, and secrets absent
  from every response and from the audit metadata.
* The test database serialises everything on one connection: it cannot show real lock contention or real concurrency.
  Do not write tests that claim to prove it. Test idempotency and ordering logically (repeat a request, check one row).
* Network: tests never call the internet. For provider calls start a local `http.createServer` on port 0 and point the
  connection's `baseUrl` (AI, `AI_ALLOW_PRIVATE_BASE_URLS=true` in tests) or `env.whatsapp.graphBaseUrl` at it.
* Run only your own files while developing: `pnpm exec vitest run test/<your-dir>`; typecheck with
  `pnpm exec tsc --noEmit` in `apps/api` (filter to your paths). Keep each test file under ~60 s.
* Never leave a process running. If you start a mock server or a worker in a test, close it in `afterAll`.

## 8. Definition of done and the final report

Done means: code written, typecheck clean for your files, your tests green, security rules above checked by tests, nothing
simulated unlabelled, seed (if listed for you) runs twice without error
(`pnpm exec tsx scripts/dev-pglite.ts --seed` or the seed test pattern in `test/seed/seed.test.ts`).

Finish with a short report: what you built (routes, files), test counts and what they cover, **what you could not verify**
(be exact: "not run against live Meta", "S3 driver unverified"), deviations from this contract, and "Needs from owner".
No marketing language, no claims you did not check.
