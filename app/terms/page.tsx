import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Terms of Use — Prompt Craft",
  description: "Simple terms for using Prompt Craft.",
};

export default function TermsPage() {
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
              Terms of Use
            </h1>
            <p className="text-base leading-relaxed text-slate-700">
              These terms explain how Prompt Craft works and what we expect from
              everyone using it.
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              What Prompt Craft does
            </h2>
            <p className="text-base leading-relaxed text-slate-700">
              Prompt Craft helps you turn rough ideas into clearer prompts
              (&ldquo;Better first drafts, fewer retries&rdquo;). AI tools can
              still make mistakes, so always review prompts and any sample test
              outputs before using them. We do not promise error-free answers or
              professional, legal, medical, or financial advice.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Acceptable use
            </h2>
            <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-slate-700">
              <li>
                Do not use Prompt Craft for harmful, abusive, or illegal tasks.
              </li>
              <li>
                Do not try to bypass daily limits, automated protections, or
                safety rules.
              </li>
              <li>
                Do not paste sensitive secrets such as passwords, ID numbers, or
                private company data.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Age, governing law, and third-party terms
            </h2>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              <strong>TODO:</strong> Fill in minimum age requirement, governing
              law / jurisdiction, and any required links or wording from
              Google&apos;s Gemini API terms before launch.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-slate-950">
              Accounts and deletion
            </h2>
            <p className="text-base leading-relaxed text-slate-700">
              You can use Prompt Craft as a guest or sign in with Google to save
              up to 100 templates. You can delete your account and saved
              templates anytime from your{" "}
              <Link
                href="/library"
                className="font-semibold text-teal-900 underline hover:text-teal-950"
              >
                Library
              </Link>
              . Questions? Visit{" "}
              <Link
                href="/contact"
                className="font-semibold text-teal-900 underline hover:text-teal-950"
              >
                Contact
              </Link>
              .
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
