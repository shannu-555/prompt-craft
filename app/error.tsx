"use client";

import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export default function ErrorPage({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f4] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="text-base font-bold tracking-tight text-slate-950 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Prompt Craft
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-12 sm:px-6">
        <section
          role="alert"
          className="w-full space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8"
        >
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Something went wrong
          </h1>
          <p className="mx-auto max-w-md text-base leading-relaxed text-slate-700">
            This page ran into an unexpected problem. Your saved templates are
            safe—try loading the page again.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Go to Home
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
