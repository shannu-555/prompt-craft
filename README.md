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

## Project Rules

See [AGENTS.md](./AGENTS.md) and the project bible in `docs/` for development guidelines.
