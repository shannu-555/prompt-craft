"use client";

import { useEffect, useState } from "react";
import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";

export type PromptVariantKey = "quick" | "detailed" | "askFirst";

export interface StoredPromptItem {
  title: string;
  promptText: string;
}

export interface StoredPromptResults {
  quick: StoredPromptItem;
  detailed: StoredPromptItem;
  askFirst: StoredPromptItem;
}

interface VariantMeta {
  key: PromptVariantKey;
  label: string;
  subtitle: string;
  badge: string;
}

const VARIANT_META: VariantMeta[] = [
  {
    key: "quick",
    label: "Quick",
    subtitle: "Best for simple, everyday tasks",
    badge: "Fast",
  },
  {
    key: "detailed",
    label: "Detailed",
    subtitle: "Best for important work with clear rules",
    badge: "Structured",
  },
  {
    key: "askFirst",
    label: "Ask Me First",
    subtitle: "Best when your idea is still rough",
    badge: "Guided",
  },
];

interface ResultsScreenProps {
  domain: DomainConfig;
  userType: UserType;
  results: StoredPromptResults;
  onEditAnswers: () => void;
  onEditIdea: () => void;
  onStartOver: () => void;
}

type CopyState = "idle" | "copied" | "error";

function PromptCard({
  meta,
  item,
}: {
  meta: VariantMeta;
  item: StoredPromptItem;
}) {
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = window.setTimeout(() => {
      setCopyState("idle");
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function handleCopy() {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(item.promptText);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-950">{meta.label}</h2>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900 ring-1 ring-teal-200">
              {meta.badge}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-800">{item.title}</p>
          <p className="text-sm text-slate-600">{meta.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex min-h-[44px] min-w-[104px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
            copyState === "copied"
              ? "bg-emerald-700 text-white"
              : "bg-teal-800 text-white hover:bg-teal-900"
          }`}
        >
          {copyState === "copied" ? "Copied!" : "Copy"}
        </button>
      </div>

      {copyState === "error" ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-950"
        >
          Could not copy automatically. Please select the prompt text below and
          copy it manually.
        </p>
      ) : null}

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <pre className="whitespace-pre-wrap break-words font-sans text-base leading-relaxed text-slate-900">
          {item.promptText}
        </pre>
      </div>
    </article>
  );
}

export function ResultsScreen({
  domain,
  userType,
  results,
  onEditAnswers,
  onEditIdea,
  onStartOver,
}: ResultsScreenProps) {
  const userLabel = USER_TYPE_OPTIONS[userType].label;

  return (
    <section aria-labelledby="results-heading" className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium text-teal-800">
          {domain.name} · {userLabel} mode
        </p>
        <h1
          id="results-heading"
          className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
        >
          Your 3 ready-to-use prompts
        </h1>
        <p className="text-base leading-relaxed text-slate-700">
          Pick one to copy into your AI chat tool. Replace any{" "}
          <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-sm text-slate-900">
            [blanks]
          </code>{" "}
          before sending.
        </p>
      </div>

      <div className="space-y-4">
        {VARIANT_META.map((meta) => (
          <PromptCard key={meta.key} meta={meta} item={results[meta.key]} />
        ))}
      </div>

      <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onEditAnswers}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Back to questions
          </button>
          <button
            type="button"
            onClick={onEditIdea}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Edit idea
          </button>
        </div>

        <button
          type="button"
          onClick={onStartOver}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-slate-100 px-4 py-2 text-base font-medium text-slate-900 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Start over
        </button>
      </div>
    </section>
  );
}
