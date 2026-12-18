import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Contact — Prompt Craft",
  description: "How to reach the Prompt Craft team for support or data requests.",
};

export default function ContactPage() {
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ?? "";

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
              Contact
            </h1>
            <p className="text-base leading-relaxed text-slate-700">
              Have a question, feedback, or a request about your data? Reach out
              below.
            </p>
          </div>

          {contactEmail ? (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
              <p className="text-sm font-semibold text-teal-950">Email</p>
              <a
                href={`mailto:${contactEmail}`}
                className="mt-1 inline-flex min-h-[44px] items-center break-all text-lg font-bold text-teal-900 underline hover:text-teal-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {contactEmail}
              </a>
            </div>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              <strong>TODO:</strong> Set <code>NEXT_PUBLIC_CONTACT_EMAIL</code>{" "}
              in your environment variables to display your support email
              address here.
            </p>
          )}

          <p className="text-sm leading-relaxed text-slate-600">
            To delete your account and saved templates right away, sign in and
            visit{" "}
            <Link
              href="/library"
              className="font-semibold text-teal-900 underline hover:text-teal-950"
            >
              Library
            </Link>
            .
          </p>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
