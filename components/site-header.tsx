"use client";

import Link from "next/link";
import type { UserType } from "@/lib/domains";
import { AuthControls } from "./auth-controls";
import { UserTypeSwitch } from "./user-type-switch";

interface SiteHeaderProps {
  activePage: "home" | "library";
  authReady: boolean;
  isSignedIn: boolean;
  authBusy: boolean;
  userType?: UserType;
  onUserTypeChange?: (next: UserType) => void;
  onBrandClick?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function SiteHeader({
  activePage,
  authReady,
  isSignedIn,
  authBusy,
  userType = "student",
  onUserTypeChange,
  onBrandClick,
  onSignIn,
  onSignOut,
}: SiteHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-3">
          {onBrandClick ? (
            <button
              type="button"
              onClick={onBrandClick}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 text-left text-lg font-bold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700"
              />
              Prompt Craft
            </button>
          ) : (
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 text-left text-lg font-bold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700"
              />
              Prompt Craft
            </Link>
          )}

          <Link
            href="/library"
            aria-current={activePage === "library" ? "page" : undefined}
            className={`inline-flex min-h-[40px] items-center rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
              activePage === "library"
                ? "bg-teal-50 text-teal-900 ring-1 ring-teal-200"
                : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
            }`}
          >
            Library
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUserTypeChange ? (
            <UserTypeSwitch
              value={userType}
              onChange={onUserTypeChange}
              size="compact"
            />
          ) : null}
          <AuthControls
            isReady={authReady}
            isSignedIn={isSignedIn}
            isBusy={authBusy}
            userType={userType}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
          />
        </div>
      </div>
    </header>
  );
}
