"use client";

import type { UserType } from "@/lib/domains";

interface AuthControlsProps {
  isReady: boolean;
  isSignedIn: boolean;
  isBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  userType: UserType;
}

export function AuthControls({
  isReady,
  isSignedIn,
  isBusy,
  onSignIn,
  onSignOut,
}: AuthControlsProps) {
  if (!isReady) {
    return (
      <span className="inline-flex min-h-[40px] items-center px-2 text-sm text-slate-500">
        ...
      </span>
    );
  }

  if (isSignedIn) {
    return (
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
          Signed in
        </span>
        <button
          type="button"
          disabled={isBusy}
          onClick={onSignOut}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          {isBusy ? "Signing out..." : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={isBusy}
      onClick={onSignIn}
      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
    >
      {isBusy ? "Signing in..." : "Sign in with Google"}
    </button>
  );
}
