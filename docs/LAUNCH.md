# Production Launch Runbook

Follow this sequence strictly so database schema changes exist before new application code serves traffic. Never put real keys, tokens, or secrets into Git or documentation.

---

## 1. Create a Separate Production Supabase Project

Do not share your development Supabase project with production traffic. Create a fresh production Supabase project, save its keys strictly in your local secure password manager / Vercel Environment Variables UI, and apply all migrations below before deploying.

## 2. Run Database Migrations in Exact Filename Order

Open **Supabase Dashboard -> SQL Editor** on the **production** project and run each file in exact order:

1. `supabase/migrations/20261218000100_initial_schema.sql` — tables (`profiles`, `templates`, `feedback`, `usage`, `events`), constraints, indexes, RLS policies, and revokes.
2. `supabase/migrations/20261218000200_template_limit.sql` — 100-template per-user trigger cap.
3. `supabase/migrations/20261218000300_usage_functions.sql` — initial atomic `reserve_usage`, `refund_usage`, `get_usage_counts`, `current_india_date`.
4. `supabase/migrations/20261219000100_security_search_path_fix.sql` — locks `search_path = ''` on `set_updated_at` and `enforce_template_limit`.
5. `supabase/migrations/20261219000200_hardening_usage_and_retention.sql` — adds `event_count`, `refund_count`, `upstream_call_count`, capped `refund_usage`, `upstream_call` tracking, and `cleanup_old_telemetry`.

Verify the database functions with [supabase/tests/test_usage_limits.sql](../supabase/tests/test_usage_limits.sql) (checks reserve, rollback, zero-floor + refund cap, event/upstream counters, and telemetry retention, cleaning up its `__test_` rows automatically).

## 3. Schedule Telemetry Retention (`pg_cron`)

Run this SQL once in the production SQL Editor to purge telemetry rows older than 90 days nightly at 21:00 UTC (02:30 AM IST):

```sql
create extension if not exists pg_cron with schema extensions;

select cron.schedule(
  'prompt-craft-telemetry-cleanup',
  '0 21 * * *',
  $$select public.cleanup_old_telemetry(90, 1000);$$
);
```

If `pg_cron` is not enabled on your plan, run this manually on a schedule from the SQL Editor or an admin job:

```sql
select * from public.cleanup_old_telemetry(90, 1000);
```

## 4. Production Supabase Checklist

- [ ] **Email provider OFF**: Authentication -> Providers -> Email disabled.
- [ ] **Anonymous sign-ins OFF**: Authentication -> Settings -> Allow anonymous sign-ins disabled.
- [ ] **Google provider ON**: Authentication -> Providers -> Google enabled with your production Google OAuth Client ID and Client Secret.
- [ ] **Site URL set**: Authentication -> URL Configuration -> Site URL set to `https://<your-live-domain>`.
- [ ] **Redirect URLs set**: Add `https://<your-live-domain>/auth/callback` (exact origin + `/auth/callback`).
- [ ] **Security Advisor clean**: Open Supabase Security Advisor and verify zero warnings/errors (`RLS` enabled on all tables, `anon`/`authenticated` blocked from `usage`, `events`, `feedback`, and functions locked with `search_path = ''`).
- [ ] **`pg_cron` scheduled**: Confirm `prompt-craft-telemetry-cleanup` is registered (or manual schedule noted).
- [ ] **Project capacity active**: Confirm the project is not paused and is not near free-tier connection/row/egress limits.

## 5. Google Cloud OAuth Setup

1. Open Google Cloud Console -> **APIs & Services -> Credentials** -> your OAuth 2.0 Web Client:
   - **Authorized JavaScript origins**: add `https://<your-live-domain>`.
   - **Authorized redirect URIs**: add `https://<your-prod-supabase-ref>.supabase.co/auth/v1/callback`.
2. Open **Google Auth Platform / OAuth consent screen**:
   - Set app name (`Prompt Craft`), support email, and authorized domain.
   - Set Homepage link (`https://<your-live-domain>`), Privacy Policy link (`https://<your-live-domain>/privacy`), and Terms of Service link (`https://<your-live-domain>/terms`).
   - Request only minimal profile/email scopes.
3. Under **Audience**, click **Publish app** (move from Testing to In Production) so any user with a Google account can sign in.

## 6. Production Environment Variables (Vercel)

Set these in **Vercel Project -> Settings -> Environment Variables** (names only—never commit values):

### Required
- `NEXT_PUBLIC_SITE_URL` — Live `https://` origin (no trailing path), e.g. `https://your-domain.com`.
- `NEXT_PUBLIC_CONTACT_EMAIL` — Support email displayed on `/contact`.
- `NEXT_PUBLIC_SUPABASE_URL` — Plain `https://<prod-ref>.supabase.co` URL (no trailing slash, no `/rest/v1`).
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Production Supabase publishable key (must not start with `sb_secret_`).
- `SUPABASE_SECRET_KEY` — Production Supabase secret key (server-only, must not start with `sb_publishable_`).
- `USAGE_HASH_SECRET` — Random high-entropy string at least 32 characters long (generate a fresh secret distinct from local dev).
- `GEMINI_API_KEY` — Server-only Google Gemini API key from a **separate Google Cloud project dedicated to production** (never share this project/key with local dev or `npm run test:ai`, or eval runs will consume live free-tier RPD/RPM). Configure billing budget alerts/caps in Google Cloud.
- `GEMINI_MODEL` — Primary Gemini model name (for example `gemini-2.5-flash`).

### Optional
- `GEMINI_FALLBACK_MODEL` — **Leave unset on the Gemini free tier** so 503 retries do not multiply against the daily free-tier RPD cap. Only set this on a paid tier with an appropriate quota.
- `TRUSTED_CLIENT_IP_HEADER` — Leave unset on Vercel (Vercel reads `x-vercel-forwarded-for`, then `x-real-ip`).

> **Important (`NEXT_PUBLIC_` build-time inlining):** All variables prefixed with `NEXT_PUBLIC_` (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) are compiled directly into the client JavaScript bundle during `next build`. If you change any `NEXT_PUBLIC_` value in Vercel, you **must trigger a fresh build / redeploy** for the change to take effect.

Run the local pre-flight check before deploying:

```powershell
npm run check-env -- --production
```

## 7. Pre-Deploy & Post-Deploy Smoke Checks

1. Before deploying: finish all `TODO` items from `docs/CHECKLIST_PHASE8.md` and run:
   - `npm run lint`
   - `npx tsc --noEmit`
   - `npm test`
   - `npm run build`
2. After deploying to Vercel:
   - Verify `/`, `/privacy`, `/terms`, `/contact`, `/robots.txt`, and `/sitemap.xml` load with HTTPS and zero console errors.
   - Verify `/library` prompts guests to sign in cleanly.
   - Test Google sign-in, prompt creation, prompt **Test**, **Save**, and **Sign out** on the live URL.

## 8. Rollback Procedure

- **Migration rule:** Always run additive SQL migrations **before** deploying code that relies on new columns or RPC arguments. Because the new schema changes are additive (`ADD COLUMN IF NOT EXISTS`, preserved function defaults), rolling back the app code does not require destructive down-migrations.
- **How to roll back a Vercel deployment:**
  1. Open **Vercel Dashboard -> Project -> Deployments**.
  2. Locate the most recent healthy production deployment before the bad release.
  3. Open the deployment menu (`...`) and click **Instant Rollback** (or **Promote to Production**).
  4. Verify `/` and `/api/usage` immediately respond with HTTP `200`, and inspect logs (`requestId` + status codes) before re-deploying any fix.
- **Never** run destructive `DROP TABLE` or `TRUNCATE` statements during an incident rollback.
