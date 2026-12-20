# Free Hosting Setup (Least Work)

This setup keeps the existing NestJS + PostgreSQL (RLS) + Redis + Socket.IO foundation untouched and uses free tiers:

1. **PostgreSQL (Free):** Create a database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
   - Run migrations as the owner role: `MIGRATE_DATABASE_URL="<owner-url>" pnpm db:migrate`.
   - Give the limited `forma_app` role a login password: `ALTER ROLE forma_app LOGIN PASSWORD '<strong-password>';`
   - Use the `forma_app` connection string as `DATABASE_URL` (the API refuses to start with a superuser/BYPASSRLS role).
2. **Redis (Free):** Create a Redis database on [Upstash](https://upstash.com) and copy the `rediss://...` URL for `REDIS_URL`.
3. **API (`apps/api`, Free):** Connect this GitHub repo on [Render](https://render.com) as a Blueprint (`render.yaml`).
   - Fill `APP_BASE_URL` (your Vercel URL, e.g. `https://your-app.vercel.app`).
   - Fill `DATABASE_URL`, `REDIS_URL`, and `APP_ENCRYPTION_KEY` (32 random bytes base64: `openssl rand -base64 32`).
   - Note: Render's free web service sleeps when idle; wake-up can add latency to webhooks.
4. **Web (`apps/web`, Free):** Import this GitHub repo on [Vercel](https://vercel.com).
   - Set **Root Directory** to `apps/web`.
   - Add env var `API_INTERNAL_URL` pointing to your Render API URL (e.g. `https://forma-api.onrender.com`).
   - Redeploy.
