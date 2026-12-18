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

## Project Rules

See [AGENTS.md](./AGENTS.md) and the project bible in `docs/` for development guidelines.
