import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-slate-600 sm:px-6">
        <p className="font-medium text-slate-700">
          Prompt Craft — Better first drafts, fewer retries.
        </p>
        <nav aria-label="Footer links" className="flex flex-wrap items-center gap-1">
          <Link
            href="/privacy"
            className="inline-flex min-h-[40px] items-center rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="inline-flex min-h-[40px] items-center rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Terms
          </Link>
          <Link
            href="/contact"
            className="inline-flex min-h-[40px] items-center rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
}
