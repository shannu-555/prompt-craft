"use client";

import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";

interface QuestionsScreenProps {
  domain: DomainConfig;
  userType: UserType;
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, value: string) => void;
  onBack: () => void;
  onSkip: () => void;
  onGenerate: () => void;
}

export function QuestionsScreen({
  domain,
  userType,
  answers,
  onAnswerChange,
  onBack,
  onSkip,
  onGenerate,
}: QuestionsScreenProps) {
  const userLabel = USER_TYPE_OPTIONS[userType].label;
  const defaultTone = domain.defaultTone[userType];

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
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
                    onClick={() => onAnswerChange(question.id, defaultTone)}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-teal-700 px-2.5 py-1 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    Use default tone
                  </button>
                ) : null}
              </div>

              <input
                id={inputId}
                type="text"
                value={value}
                onChange={(event) =>
                  onAnswerChange(question.id, event.target.value)
                }
                placeholder={question.placeholder[userType]}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              />
            </div>
          );
        })}

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Back
          </button>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Skip questions
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-6 py-2.5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Create 3 prompts
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
