"use client";

import Link from "next/link";

export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-[#f7f7f4] font-sans text-slate-900 antialiased">
        <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-12 sm:px-6">
          <section
            role="alert"
            className="w-full space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8"
          >
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Something went wrong
            </h1>
            <p className="mx-auto max-w-md text-base leading-relaxed text-slate-700">
              We hit an unexpected error loading Prompt Craft. Please try again
              or return to the home page.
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
      </body>
    </html>
  );
}
