# Agent Instructions

Follow these project rules on every task:

1. **Follow the project bible**: Read and follow the specifications and design decisions in `docs/` before implementing or changing features.
2. **Build one phase at a time**: Complete, verify, and test the current phase before moving on to the next. Do not jump ahead or add out-of-scope features.
3. **Never put secret keys in client code or Git**: Keep API keys, service-role keys, and private credentials in server-only code and `.env.local` (which is gitignored). Never prefix server secrets with `NEXT_PUBLIC_` or commit `.env.local` or real keys to Git.
4. **Validate all input on the server**: Never trust client input. Validate and sanitize every API route and server action payload on the server before using it.
5. **Design mobile first**: Build layouts and interactions for small screens first using Tailwind CSS, then scale up cleanly for tablet and desktop breakpoints.
6. **Use simple English in the UI**: Keep all user-facing copy, labels, buttons, placeholders, and error messages clear, short, and easy to understand.
7. **Explain each change simply**: After making changes, give a brief, plain-language summary of what changed and why.

## Project Structure

- `app/` — Next.js App Router pages and API routes
- `components/` — Reusable UI components
- `lib/ai/` — Prompt engine
- `lib/db/` — Supabase clients and queries
- `lib/domains.ts` — Domain list and questions
- `supabase/` — SQL migrations
- `tests/` — Test files
- `docs/` — Project bible and notes

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
