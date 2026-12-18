"use client";

import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";

export interface UsageBucket {
  remaining: number;
  limit: number;
}

export interface ClientUsageSummary {
  isSignedIn: boolean;
  generate: UsageBucket;
  test: UsageBucket;
  resetLabel: string;
}

interface QuestionsScreenProps {
  domain: DomainConfig;
  userType: UserType;
  answers: Record<string, string>;
  isLoading: boolean;
  errorMessage: string | null;
  usage: ClientUsageSummary | null;
  isSignedIn: boolean;
  authBusy: boolean;
  onRequestSignIn: () => void;
  onAnswerChange: (questionId: string, value: string) => void;
  onBack: () => void;
  onSkip: () => void;
  onGenerate: () => void;
  onRetry: () => void;
}

export function QuestionsScreen({
  domain,
  userType,
  answers,
  isLoading,
  errorMessage,
  usage,
  isSignedIn,
  authBusy,
  onRequestSignIn,
  onAnswerChange,
  onBack,
  onSkip,
  onGenerate,
  onRetry,
}: QuestionsScreenProps) {
  const userLabel = USER_TYPE_OPTIONS[userType].label;
  const defaultTone = domain.defaultTone[userType];
  const generateLimitReached = Boolean(usage && usage.generate.remaining <= 0);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isLoading || generateLimitReached) return;
    onGenerate();
  }

  return (
    <section aria-labelledby="questions-heading" className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium text-teal-800">{domain.name}</p>
        <h1
          id="questions-heading"
          className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
        >
          Add a few details (optional)
        </h1>
        <p className="text-base leading-relaxed text-slate-700">
          Answer what you know, or skip any question to leave a{" "}
          <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-sm text-slate-900">
            [blank]
          </code>{" "}
          you can fill in later.
        </p>
      </div>

      <div className="rounded-2xl border border-teal-200 bg-teal-50/60 px-4 py-3 text-sm leading-relaxed text-teal-950">
        <span className="font-semibold">{userLabel} tone default:</span>{" "}
        {defaultTone}
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {domain.questions.map((question) => {
          const inputId = `question-${question.id}`;
          const value = answers[question.id] ?? "";
          const isToneQuestion = question.id === "tone";

          return (
            <div
              key={question.id}
              className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="block text-base font-semibold text-slate-900"
                >
                  {question.label}
                </label>
                {isToneQuestion ? (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onAnswerChange(question.id, defaultTone)}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-teal-700 px-2.5 py-1 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    Use default tone
                  </button>
                ) : null}
              </div>

              <input
                id={inputId}
                type="text"
                disabled={isLoading}
                value={value}
                onChange={(event) =>
                  onAnswerChange(question.id, event.target.value)
                }
                placeholder={question.placeholder[userType]}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-950 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              />
            </div>
          );
        })}

        {isLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3.5 text-base font-medium text-teal-950"
          >
            <span
              aria-hidden="true"
              className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-teal-800 border-t-transparent"
            />
            Writing your prompts...
          </div>
        ) : null}

        {generateLimitReached ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm font-medium leading-relaxed text-amber-950">
              Daily prompt limit reached ({usage?.generate.remaining} of{" "}
              {usage?.generate.limit} left today). Resets at{" "}
              {usage?.resetLabel}.
              {!isSignedIn
                ? " Sign in with Google for higher daily limits."
                : ""}
            </p>
            {!isSignedIn ? (
              <button
                type="button"
                disabled={authBusy}
                onClick={onRequestSignIn}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {authBusy ? "Signing in..." : "Sign in with Google"}
              </button>
            ) : null}
          </div>
        ) : null}

        {errorMessage && !isLoading ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm font-medium leading-relaxed text-red-900">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-red-700 bg-white px-4 py-2 text-sm font-semibold text-red-900 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              Try again
            </button>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Back
          </button>

          <div className="flex flex-col gap-2 sm:items-end">
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={isLoading || generateLimitReached}
                onClick={onSkip}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Skip questions
              </button>
              <button
                type="submit"
                disabled={isLoading || generateLimitReached}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-6 py-2.5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {isLoading ? "Writing your prompts..." : "Create 3 prompts"}
              </button>
            </div>
            {usage ? (
              <p className="text-xs font-medium text-slate-600">
                {usage.generate.remaining} of {usage.generate.limit} left today
              </p>
            ) : null}
          </div>
        </div>
      </form>
    </section>
  );
}
