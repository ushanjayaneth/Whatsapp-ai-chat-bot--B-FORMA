# apps/web — Step 1 (Web foundation & sign-in screens)

Next.js 16 App Router web app for **FORMA AI Sales**.

## What is built
- Same-origin `/api/*` rewrite to `API_INTERNAL_URL` (default `http://127.0.0.1:4000`) and strict CSP headers (`next.config.ts`).
- Tailwind 4 theme tokens (dark charcoal sidebar, emerald green primary, white/slate surfaces), light & dark mode (`next-themes`), `Inter` + `Noto Sans Sinhala` variable fonts.
- API client (`src/lib/api.ts`) sending `credentials: 'include'` and `x-csrf-token` on mutating requests.
- Lightweight English / Sinhala i18n (`src/i18n/*`).
- Single-registry sidebar (`src/config/navigation.ts`); unbuilt modules are disabled with a phase tag.
- PWA manifest, icons (`scripts/make-icons.mjs`), and service worker (`public/sw.js`) that never caches `/api` or authenticated pages.
- Pages: `/login`, `/mfa-verify`, `/mfa-setup`, `/dashboard`, `/security`.
- Dev mock API (`dev/mock-api.mjs`, clearly labelled simulated) and Playwright spec (`e2e/auth.spec.ts`).

## Run locally
```bash
# Against the real API (requires redis-server and pnpm stack:pglite --seed)
pnpm --filter @forma/web dev

# Or against the simulated auth-only mock API (no Redis needed)
pnpm --filter @forma/web mock-api
pnpm --filter @forma/web dev
```
