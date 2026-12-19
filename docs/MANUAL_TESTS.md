# Manual Test Checklist (Phase 9)

These checks cover real Google sign-in, multi-account isolation, real devices, network conditions, multilingual scripts, and failure modes that automated mocked tests cannot verify.

## Run order

Run these checks against a production build (`npm run build && npm start`) unless testing a local invalid `GEMINI_API_KEY`:

1. **Test 9** (invalid `GEMINI_API_KEY`) first if checking locally, then restore your real key before restarting.
2. **Tests 7 & 8** (empty/very long inputs, Telugu and Hindi scripts) as a guest or signed-in user.
3. **Tests 4 & 5** (other devices/browsers and slow/offline network).
4. **Tests 1, 2, 6** (Google sign-in/out, expired session, and second-account isolation).
5. **Test 3** (browser account deletion with `DELETE`) last, using a disposable Google test account.

---

## Manual checks

1. [ ] **Google sign-in and sign-out** — Result: ________
   1. Run `npm run build && npm start` and open `http://localhost:3000`.
   2. Create prompts as a guest so the Results screen shows 3 cards.
   3. Click **Save** on a card, then click **Sign in with Google** and finish OAuth consent.
   4. Refresh the page, open `/library`, then return to `/` and click **Sign out** in the header.
   - **Expected result:** OAuth redirects cleanly back to `/` with your generated prompts preserved; your session persists across refresh; `/library` loads your templates area; signing out returns to guest mode and clears temporary tab prompts from `sessionStorage`.

2. [ ] **Second Google account isolation & Supabase role-switcher check** — Result: ________
   1. Sign in as **Account A**, save a template in `/library`, and copy its `/library/<template-id>` URL.
   2. Sign out, sign in with a second Google account (**Account B**), open `/library`, and paste Account A's `/library/<template-id>` URL into the address bar.
   3. In the Supabase Dashboard, open **Table Editor** or **SQL Editor** and use the role/impersonation switcher to query `public.templates`, `public.profiles`, `public.events`, `public.feedback`, and `public.usage` as `anon` and as Account B (`authenticated`).
   - **Expected result:** Account B sees `0` of Account A's templates in `/library` and sees the friendly not-found screen on Account A's URL; Supabase `anon` and Account B queries return `0` of Account A's rows and receive permission denied on server-only tables (`events`, `feedback`, `usage`).

3. [ ] **Account deletion in browser (`DELETE` confirmation)** — Result: ________
   1. Sign in with a disposable Google test account and save at least 1 template.
   2. Open `/library` and click **Delete my account**.
   3. Type `delete` (lowercase) first and confirm submit stays disabled; then type `DELETE` and submit.
   4. Refresh `/library`, then check Supabase `auth.users`, `profiles`, `templates`, `events`, and that user's hashed `usage` rows.
   - **Expected result:** Only exact `DELETE` submits; app signs out, clears auth/guest cookies and `sessionStorage`, shows confirmation message, and `0` records remain for that account in Supabase.

4. [ ] **Other devices and browsers** — Result: ________
   1. Open the app on a real phone (`~360px`–`390px` width), a tablet, and a desktop browser (Chrome, Firefox, and Safari/iOS Safari if available).
   2. Complete the flow from Home -> Results -> Copy -> Library -> Use template using both touch and keyboard-only (`Tab`, `Enter`, `Space`, `Escape`).
   - **Expected result:** No sideways scrolling on any screen, large readable text, all tap targets reachable cleanly, focus outlines visible on every control, and Copy works cleanly.

5. [ ] **Slow or offline network** — Result: ________
   1. Open browser DevTools -> Network and throttle to **Slow 3G**.
   2. Start prompt generation, then reload the page mid-request before Gemini responds.
   3. Switch Network to **Offline**, try **Create 3 prompts** and **Test**, wait for the error, then switch back to **Online** and click **Try again**.
   - **Expected result:** Reloading mid-request does not trap the user on an endless loading spinner; offline errors show plain friendly messages; double clicks do not submit twice; clicking **Try again** online succeeds without losing answers.

6. [ ] **Expired or revoked session recovery** — Result: ________
   1. Sign in, open `/library` in Tab 1 and `/` (Results) in Tab 2.
   2. In Tab 1, click **Sign out** (or clear `sb-*` auth cookies in DevTools).
   3. In Tab 2, try to **Save** a template or reload `/library` in Tab 1 and try editing/deleting.
   - **Expected result:** No crash, raw Supabase error, or cross-user leakage; app prompts cleanly to sign in again while keeping generated guest results intact until sign-in completes.

7. [ ] **Very long and empty inputs** — Result: ________
   1. On the Idea screen, submit empty text `""`, spaces only, `4` characters, and a `2,001+` character paste.
   2. On Questions, leave all answers blank (`Skip`) and also try pasting long text (`500+` chars) into an answer.
   3. In Save / Edit template, submit empty title/body, invalid `[blank]` syntax (newlines or `[` inside blank names), and an `8,000`-character prompt body.
   - **Expected result:** Empty/whitespace and oversized inputs show clear plain-English validation messages both in the browser and from the server (`400`); skipped questions still generate prompts cleanly; no unhandled crashes or truncated broken layouts.

8. [ ] **Telugu and Hindi text** — Result: ________
   1. Enter a Telugu idea (e.g., `"నా కాలేజీ ప్రాజెక్ట్ గురించి తెలుగులో ఒక చిన్న వివరణ రాయడానికి సహాయం చేయి"`) and generate prompts.
   2. Enter a Hindi idea and Hindi answers (e.g., `"छात्रों के लिए समय प्रबंधन पर एक आसान गाइड लिखें"`), generate prompts, save as a template with a Telugu/Hindi title and `[విషయం]` / `[विषय]` blanks, open `/library/[id]` Use screen, fill the blanks in Telugu/Hindi, and **Copy**.
   - **Expected result:** Telugu and Hindi glyphs render cleanly with no mojibake/garbled characters, blanks extract and replace properly in live preview, clipboard copy preserves exact Unicode text, and saving/reloading works without overflow at `360px`.

9. [ ] **Invalid `GEMINI_API_KEY` handling** — Result: ________
   1. Locally only (do not push): temporarily replace `GEMINI_API_KEY` in `.env.local` with an invalid string, restart the server, and run **Create 3 prompts** and **Test**.
   2. Inspect browser UI, Network response body, and server terminal logs, then immediately restore your valid `GEMINI_API_KEY` and restart.
   - **Expected result:** Browser displays a friendly error (`Could not create prompts right now. Please try again.`), neither the invalid key nor raw SDK/user text appears in browser JSON or server logs, and daily quota is handled cleanly.
