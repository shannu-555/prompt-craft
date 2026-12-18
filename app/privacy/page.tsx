import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Privacy Policy — Prompt Craft",
  description:
    "Plain-language summary of what Prompt Craft stores, cookies used, and how to delete your data.",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f4] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 text-lg font-bold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700"
            />
            Prompt Craft
          </Link>
          <Link
            href="/library"
            className="inline-flex min-h-[44px] items-center rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Library
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="space-y-2">
            <p className="text-sm text-slate-600">
              Last updated: December 18, 2026
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950">
              Privacy Policy
            </h1>
            <p className="text-base leading-relaxed text-slate-700">
              We try to collect as little data as possible and explain everything
              here in plain English.
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">What we store</h2>
            <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-slate-700">
              <li>
                <strong>Google sign-in identity:</strong> If you choose to sign
                in, Supabase handles your Google sign-in and stores your account
                identifier. We store your Student or Professional choice in your
                profile.
              </li>
              <li>
                <strong>Saved templates:</strong> Only the prompts you choose to
                save to your library (title, prompt text, domain, style, and
                blank hints).
              </li>
              <li>
                <strong>Anonymous usage counters and events:</strong> Daily
                counts for prompt generation and sample tests (using a hashed
                session/user key and hashed IP where enabled, never raw IPs),
                plus simple events (copy, save, reuse) with no prompt or idea
                text.
              </li>
              <li>
                <strong>Thumbs ratings:</strong> Domain, prompt style, and
                whether you chose Helpful or Needs work—with no text attached.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Ideas, prompts, and the Gemini API
            </h2>
            <p className="text-base leading-relaxed text-slate-700">
              The idea and answers you type are sent to{" "}
              <strong>Google&apos;s Gemini API</strong> to create your 3 prompts
              (and to run a sample test if you press Test). We do{" "}
              <strong>not</strong> store your raw ideas or test outputs in our
              database, and we only store a prompt if you click Save.
            </p>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              <strong>TODO:</strong> Insert exact wording on how Google&apos;s
              Gemini API handles and retains API request data after reviewing
              Google&apos;s current Gemini API Terms of Service and privacy
              documentation.
            </p>
            <p className="text-sm leading-relaxed text-slate-600">
              Please do not paste passwords, ID numbers, or confidential office
              data into the app.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Cookies and browser storage
            </h2>
            <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-slate-700">
              <li>
                <strong>Login cookies:</strong> Set by Supabase when you sign in
                with Google so your session stays active across pages.
              </li>
              <li>
                <strong>Guest counter cookie:</strong> A signed, HTTP-only
                cookie (<code>pc_gid</code>) used to count daily guest limits
                without asking you to sign in.
              </li>
              <li>
                <strong>Tab storage:</strong> Temporary{" "}
                <code>sessionStorage</code> in your browser keeps your in-progress
                idea and generated results across refreshes and sign-in
                redirects, and clears when you sign out.
              </li>
            </ul>
            <p className="text-base leading-relaxed text-slate-700">
              We do not use third-party advertising cookies or analytics
              trackers.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Age requirement and region
            </h2>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              <strong>TODO:</strong> Specify minimum age requirement (for
              example, 13+ or 18+) and any regional privacy notices before
              public launch.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              How to delete your data
            </h2>
            <p className="text-base leading-relaxed text-slate-700">
              If you are signed in, go to your{" "}
              <Link
                href="/library"
                className="font-semibold text-teal-900 underline hover:text-teal-950"
              >
                Library
              </Link>{" "}
              and use <strong>Delete my account</strong>. This removes your
              account, profile, saved templates, event links, and hashed usage
              records. You can also reach out through our{" "}
              <Link
                href="/contact"
                className="font-semibold text-teal-900 underline hover:text-teal-950"
              >
                Contact
              </Link>{" "}
              page.
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
