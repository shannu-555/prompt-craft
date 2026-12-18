import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Page Not Found — Prompt Craft",
  description: "The page you are looking for could not be found.",
};

export default function NotFoundPage() {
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
          <Link
            href="/library"
            className="inline-flex min-h-[40px] items-center rounded-lg px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Library
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-12 sm:px-6">
        <section className="w-full space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
          <p className="text-sm font-semibold tracking-wide text-teal-800 uppercase">
            404
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            We could not find that page
          </h1>
          <p className="mx-auto max-w-md text-base leading-relaxed text-slate-700">
            The link may be out of date or typed wrong. You can head back home
            to build a prompt or check your saved library.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Go to Home
            </Link>
            <Link
              href="/library"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Open Library
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
