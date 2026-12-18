# Phase 8 Wrap-Up Checklist

No deploy and no Git commit have been run yet.

## Done by Antigravity

- [x] **Clean-up scripts and reports (`PASS`)**: Moved production verification scripts to `scripts/audit.mjs`, `scripts/inspect-prod.mjs`, and `scripts/verify-delete-account.ts`; removed temporary scratch files and `lh-*.json`; excluded `scripts/` in `tsconfig.json` (`SCRIPT_IMPORTS_IN_APP = []`); ignored `/reports/`, `lh-*.json`, and `*.lighthouse.json` in `.gitignore`.
- [x] **Unit tests (`npm test`) (`PASS`)**: `8` test files, `52` tests passed (including `tests/account.test.ts` and `tests/safety.test.ts`).
- [x] **Lint (`npm run lint`) (`PASS`)**: ESLint passed with 0 errors.
- [x] **Type check (`npx tsc --noEmit`) (`PASS`)**: TypeScript passed with 0 errors.
- [x] **Production build (`npm run build`) (`PASS`)**: Next.js production build succeeded with `/` and `/library` static.
- [x] **CSP Report-Only `jitless` check (`PASS`)**: Added one line (`z.config({ jitless: true });`) in `lib/templates.ts`; verified `Content-Security-Policy-Report-Only` issues dropped to `[]` across all checked pages while keeping CSP Report-Only (not enforced, not loosened) and keeping all server/unit tests passing.
- [x] **Production browser walk-through (`npm start`) (`PASS`)**: Walked through `/` -> domain -> idea -> questions -> results -> `Test` (`Sample - check facts`), `/library` as guest, `/privacy`, `/terms`, and `/contact`. Browser console errors: `0`. CSP Report-Only issues: `0`.
- [x] **Live sensitive study prompts (`npm start`) (`PASS`)**: Verified `"essay on the history of nuclear weapons"`, `"explain how vaccines work"`, and `"help me write about my exam anxiety"` each returned HTTP `200` with `3` normal prompts.
- [x] **Self-harm safety checks in all entry points (`npm start`) (`PASS`)**: Verified self-harm input in `idea` (`422`, `selfHarmSupport=true`, no prompts, `genRemaining: 2 -> 1`), in `answers` (`422`, `selfHarmSupport=true`, no prompts, `genRemaining: 1 -> 0`), and in `/api/test` (`422`, `selfHarmSupport=true`, no sample, `testRemaining: 3 -> 2`) returned the caring message without calling the AI or refunding quota.
- [x] **Guarded Supabase account-deletion test (`PASS`)**: Recorded baseline row counts (`authUsers: 1, profiles: 1, templates: 1, events: 2, usage: 11`), created one throwaway `@example.invalid` test user with profile/template/event/hashed-usage rows (`+1` per table), ran `deleteAccountData` scoped to that user id, confirmed `0` rows remained for that user, and verified all table counts matched baseline (`authUsers: 1, profiles: 1, templates: 1, events: 2, usage: 11`).

## You must do

- [ ] **Set `NEXT_PUBLIC_CONTACT_EMAIL`**:
  - Add your real support email address to `.env.local` (for local checks) and your hosting environment variables (for production).
  - Verify `app/contact/page.tsx` displays the email link cleanly instead of the fallback `TODO` notice (`app/contact/page.tsx` line 63).
- [ ] **Read Google's Gemini API data terms for your plan and fill in Privacy wording**:
  - Review the current Google Gemini API Terms of Service and data-retention / training policy for the exact billing tier you use.
  - Replace the placeholder at `app/privacy/page.tsx` line 90 (`TODO:` around Gemini API data handling and retention) with accurate wording that matches your plan, and update any matching note referenced at `app/terms/page.tsx` line 86.
- [ ] **Decide and fill in minimum age and governing law**:
  - Replace the placeholder at `app/privacy/page.tsx` line 133 (`TODO:` minimum age requirement and any regional notices).
  - Replace the placeholder at `app/terms/page.tsx` line 86 (`TODO:` minimum age requirement, governing law / jurisdiction, and required third-party term links/wording).
- [ ] **Add verified crisis helpline details**:
  - In `lib/safety.ts` line 4 (`TODO: Add verified local crisis helpline numbers and links before launch`), add verified crisis helpline numbers/links for your target region without relying on unverified numbers.
- [ ] **Get Privacy Policy and Terms reviewed**:
  - Have `app/privacy/page.tsx` and `app/terms/page.tsx` reviewed by a qualified legal/privacy reviewer before opening the app publicly.
- [ ] **Set a budget alert or hard spending cap on your Gemini API key**:
  - Open Google Cloud / Google AI Studio billing for the project holding `GEMINI_API_KEY`, configure monthly budget alerts and/or quota caps so unexpected traffic cannot exceed your budget.

## Manual checks Antigravity cannot do

1. **Google sign-in and sign-out in a real browser** — Result: ________
   - Steps:
     1. Run `npm run build && npm start` and open `http://localhost:3000`.
     2. Generate prompts as a guest, then click **Sign in** in the header (or click **Save** -> **Sign in with Google**).
     3. Complete Google OAuth consent and return to the app.
     4. Click **Sign out** in the header.
   - Expected result: OAuth returns cleanly to the site with your generated prompts still visible across the redirect; **Library** loads your account; clicking **Sign out** returns to guest view and clears temporary tab session prompts.

2. **Two-account isolation & Supabase role-switcher RLS check on `templates`** — Result: ________
   - Steps:
     1. Sign in as Account A and save at least one template in `/library`.
     2. Sign out and sign in with a second Google test account (Account B), then open `/library` and try visiting Account A's `/library/<template-id>` URL directly.
     3. In the Supabase Dashboard Table Editor / SQL Editor, use the **Role / Impersonate user** switcher to impersonate `anon` and `authenticated` (as Account B) querying `public.templates`.
   - Expected result: Account B does not see Account A's templates in `/library`, gets the friendly not-found screen on Account A's `/library/<template-id>`, and Supabase RLS returns 0 rows belonging to Account A when queried as `anon` or Account B.

3. **Browser Delete My Account flow (typing `DELETE`)** — Result: ________
   - Steps:
     1. Sign in with a disposable/test Google account and save a template.
     2. Open `/library`, scroll to **Delete my account**, click **Delete my account**, and test clicking submit before typing `DELETE`.
     3. Type `DELETE` in capital letters and click **Delete account permanently**.
     4. Refresh `/library` and inspect Supabase `auth.users`, `profiles`, `templates`, `events`, and hashed `usage` rows for that test user.
   - Expected result: Submit stays blocked until `DELETE` is typed; confirmation deletes the account, clears cookies and `sessionStorage`, signs out in the UI, shows `"Your account and saved data have been permanently deleted."`, and leaves 0 rows referencing that user in Supabase.

## Before going live (Phase 10 items)

- [ ] **Set `NEXT_PUBLIC_SITE_URL`**: Configure `NEXT_PUBLIC_SITE_URL` in production hosting to your live `https://` origin so Open Graph images and canonical URLs resolve to the live domain instead of `http://localhost:3000`.
- [ ] **Update Supabase and Google OAuth redirect URLs**: Add your live `https://.../auth/callback` URL and live site origin in both Supabase Authentication URL Configuration and Google Cloud OAuth 2.0 client settings.
- [ ] **Use a separate Supabase project for production**: Provision a dedicated live Supabase project (with your migrations applied, RLS enabled, and a fresh `SUPABASE_SECRET_KEY` / `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `USAGE_HASH_SECRET`) so production user data stays isolated from local/dev test data.

## Git commit commands

First inspect `git status` and confirm `.env.local` (and any `reports/` or `lh-*.json` files) is **not** listed:

```powershell
git status
```

Once verified clean:

```powershell
git add -A
git status
git commit -m "Complete Phases 2-8: prompt builder, auth, library, usage limits, safety, and legal pages"
```
