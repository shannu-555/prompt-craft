"use client";

import type { UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";
import { UserTypeSwitch } from "./user-type-switch";

interface HomeScreenProps {
  userType: UserType;
  onUserTypeChange: (next: UserType) => void;
  onStart: () => void;
}

const EXAMPLES: Record<
  UserType,
  {
    before: string;
    after: string;
  }
> = {
  student: {
    before: "Explain recursion.",
    after:
      "Explain recursion to a first-year student using a simple everyday analogy. Keep it under 150 words, then give me 3 short quiz questions to test myself. Tell me if anything depends on what course I am taking.",
  },
  professional: {
    before: "Write a client delay email.",
    after:
      "Write a warm, clear email to [client name] explaining that our delivery date moved by 4 days to [new date]. Keep it under 120 words, state the next step clearly, and do not invent reasons I did not share.",
  },
};

export function HomeScreen({
  userType,
  onUserTypeChange,
  onStart,
}: HomeScreenProps) {
  const activeExample = EXAMPLES[userType];
  const userInfo = USER_TYPE_OPTIONS[userType];

  return (
    <section aria-labelledby="home-heading" className="space-y-8">
      <div className="space-y-4">
        <p className="inline-flex rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-sm font-medium text-teal-900">
          Free prompt builder
        </p>
        <h1
          id="home-heading"
          className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
        >
          Better first drafts, fewer retries.
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-slate-700">
          Turn a rough idea into 3 clear, ready-to-use prompts you can paste into
          any AI chat tool. No prompt jargon needed.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Who are you writing for?
            </h2>
            <p className="text-sm text-slate-600">{userInfo.shortDescription}</p>
          </div>
          <UserTypeSwitch value={userType} onChange={onUserTypeChange} />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Default tone: <span className="font-medium text-slate-800">{userInfo.defaultTone}</span>
        </p>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          See the difference ({userInfo.label} example)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Before (vague line)
            </p>
            <p className="mt-2 text-base leading-relaxed text-slate-700">
              &ldquo;{activeExample.before}&rdquo;
            </p>
            <p className="mt-3 text-sm text-slate-500">
              Often leads to generic answers and multiple follow-ups.
            </p>
          </div>

          <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
            <p className="text-xs font-semibold tracking-wide text-teal-900 uppercase">
              After (clear prompt)
            </p>
            <p className="mt-2 text-base leading-relaxed text-slate-900">
              &ldquo;{activeExample.after}&rdquo;
            </p>
            <p className="mt-3 text-sm text-teal-900">
              Clear goal, audience, length, and fill-in blanks.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onStart}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-800 px-6 py-3 text-base font-semibold text-white shadow-xs transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:w-auto"
        >
          Start building a prompt
        </button>
        <p className="text-sm text-slate-600">
          Takes less than a minute. No sign-in needed.
        </p>
      </div>
    </section>
  );
}
