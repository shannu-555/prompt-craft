"use client";

import { useRef, useState } from "react";
import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";

const MIN_IDEA_LENGTH = 5;
const MAX_IDEA_LENGTH = 2_000;

interface IdeaScreenProps {
  domain: DomainConfig;
  userType: UserType;
  idea: string;
  onIdeaChange: (next: string) => void;
  onChangeDomain: () => void;
  onContinue: () => void;
}

export function IdeaScreen({
  domain,
  userType,
  idea,
  onIdeaChange,
  onChangeDomain,
  onContinue,
}: IdeaScreenProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const example = domain.examples[userType];
  const userLabel = USER_TYPE_OPTIONS[userType].label;

  function handleIdeaUpdate(nextValue: string) {
    onIdeaChange(nextValue);
    const trimmedLength = nextValue.trim().length;
    if (
      errorMessage &&
      trimmedLength >= MIN_IDEA_LENGTH &&
      trimmedLength <= MAX_IDEA_LENGTH
    ) {
      setErrorMessage(null);
    }
  }

  function handleUseExample() {
    onIdeaChange(example.idea);
    setErrorMessage(null);
    textareaRef.current?.focus();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedLength = idea.trim().length;

    if (trimmedLength === 0) {
      setErrorMessage(
        "Please write a short idea first so we can build your prompts."
      );
      textareaRef.current?.focus();
      return;
    }

    if (trimmedLength < MIN_IDEA_LENGTH) {
      setErrorMessage(
        `Please write at least ${MIN_IDEA_LENGTH} characters so we have enough to work with.`
      );
      textareaRef.current?.focus();
      return;
    }

    if (trimmedLength > MAX_IDEA_LENGTH) {
      setErrorMessage(
        `Please keep your idea under ${MAX_IDEA_LENGTH} characters.`
      );
      textareaRef.current?.focus();
      return;
    }

    setErrorMessage(null);
    onContinue();
  }

  return (
    <section aria-labelledby="idea-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-teal-800">{domain.name}</p>
          <h1
            id="idea-heading"
            className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
          >
            What is your rough idea?
          </h1>
        </div>
        <button
          type="button"
          onClick={onChangeDomain}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Change domain
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              {userLabel} example ({example.title})
            </p>
            <p className="text-base leading-relaxed text-slate-800">
              &ldquo;{example.idea}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseExample}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-teal-700 bg-white px-3.5 py-2 text-sm font-semibold text-teal-900 transition-colors hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Use this example
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="idea-input"
            className="block text-base font-semibold text-slate-900"
          >
            Describe what you want help with
          </label>

          {domain.requiresPastedTextBlank ? (
            <p className="text-sm leading-relaxed text-slate-700">
              No need to paste your full text here. Describe what you want done,
              and we will add a{" "}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-slate-900">
                [paste your text here]
              </code>{" "}
              blank to your prompts.
            </p>
          ) : null}

          <textarea
            ref={textareaRef}
            id="idea-input"
            rows={5}
            value={idea}
            onChange={(event) => handleIdeaUpdate(event.target.value)}
            placeholder={example.idea}
            aria-invalid={errorMessage ? "true" : "false"}
            aria-describedby={
              errorMessage ? "idea-error idea-privacy" : "idea-privacy"
            }
            className={`w-full rounded-2xl border bg-white p-4 text-base leading-relaxed text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
              errorMessage ? "border-red-600" : "border-slate-300"
            }`}
          />

          {errorMessage ? (
            <p
              id="idea-error"
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900"
            >
              {errorMessage}
            </p>
          ) : null}

          <p
            id="idea-privacy"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950"
          >
            <span className="font-semibold">Privacy reminder:</span> Do not
            paste passwords, ID numbers, or confidential office data.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onChangeDomain}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Back
          </button>
          <button
            type="submit"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-6 py-2.5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Next: Quick questions
          </button>
        </div>
      </form>
    </section>
  );
}
