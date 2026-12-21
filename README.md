# Prompt Craft

A Next.js (App Router, TypeScript, Tailwind CSS, ESLint) application.

## Folder Structure

```text
app/            Pages and API routes
components/     Reusable UI components
lib/ai/         Prompt engine
lib/db/         Supabase clients and queries
lib/domains.ts  Domain list and questions
supabase/       SQL migrations
tests/          Test files
docs/           Project bible and notes
```

## Prerequisites

- Node.js 20+ (tested with Node 22)
- npm 10+

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env.local` and fill in your values (`.env.local` is ignored by Git):

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts

- `npm run dev` — Start the Next.js development server
- `npm run build` — Build the application for production
- `npm run start` — Run the production build
- `npm run lint` — Run ESLint checks
- `npm test` — Run unit tests with Vitest
- `npm run test:ai` — Run the 25-case AI evaluation and write `tests/report.md`

### Running Specific AI Evaluation Cases

You can run a subset of cases by ID using `--only` (or `--cases`) or the `ONLY` environment variable (the report will still be written and marked as a partial run):

```bash
npm run test:ai -- --only wd-5,sum-2,bp-3,bp-5
```

On Windows PowerShell (where `--` and `--only` are intercepted by PowerShell/npm), use the `ONLY` environment variable or `--cases`:

```powershell
$env:ONLY="wd-5,sum-2,bp-3,bp-5"; npm run test:ai
# or:
npx tsx --conditions=react-server tests/run-ai-eval.ts --only wd-5,sum-2,bp-3,bp-5
```

## Production settings

- `TRUSTED_CLIENT_IP_HEADER` — Optional server-only environment variable. Leave empty on Vercel (which reads `x-vercel-forwarded-for` first and `x-real-ip` second). Off Vercel in production, client IP headers are ignored unless this names the trusted header set by your reverse proxy; if no IP can be determined in production, guests fall into a shared `"unknown"` IP limit bucket.
- `USAGE_LIMITS` (defined in `lib/limits.ts`):
  - `GEMINI_FREE_TIER_RPD` (`500`): Gemini API free-tier requests/day reference cap (15 RPM, 500 RPD per Google project). Update if your model or billing tier changes.
  - `guest` (`5` generate / `3` test) & `signedIn` (`10` generate / `5` test): daily caps per guest cookie or signed-in user ID.
  - `guestIpPerDay` (`15` generate / `8` test) & `unknownIpPerDay` (`40` generate / `20` test): per-IP (and shared `"unknown"` IP fallback) daily caps in production (or when `LIMITS_STRICT=true`).
  - `globalPerDay`: total daily reservations for `generate` (`140`) and `test` (`50`) across everyone.
  - `globalUpstreamCallsPerDay` (`240`): un-refunded global daily cap on actual Gemini SDK attempts (including retries). Kept at or below half of Google's 500 RPD limit because the app day resets at midnight IST while Google's free-tier quota resets on a different schedule; failing or hitting it returns the friendly capacity message.
  - `refundsPerIdentityPerDay` (`10`): daily cap on refunded `generate`/`test` reservations per user/guest identity (refunded only on provider `429`, `503`, timeouts, or network errors).
  - `feedbackPerSessionPerDay` (`20`), `feedbackIpPerDay` (`40`), `globalFeedbackPerDay` (`500`): atomic daily caps for `POST /api/feedback`.
  - `eventsPerIdentityPerDay` (`200`), `eventsIpPerDay` (`400`), `globalEventsPerDay` (`5,000`): atomic daily caps for `POST /api/events`.
- **Separate Gemini project & keys**: Keep the production `GEMINI_API_KEY` in a separate Google Cloud project from local dev/eval work. Never run `npm run test:ai` with the production key, and leave `GEMINI_FALLBACK_MODEL` unset on the free tier.
- Telemetry retention (`DATA_RETENTION_DAYS = 90`): run `public.cleanup_old_telemetry(90, 1000)` nightly via Supabase `pg_cron` (or manually in the SQL Editor / scheduled server job) to delete old rows from `public.usage` (`usage_date`), `public.events` (`created_at`), and `public.feedback` (`created_at`) in small batches.

## Project Rules

See [AGENTS.md](./AGENTS.md) and the project bible in `docs/` for development guidelines.
