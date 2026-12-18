"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PromptVariable } from "@/lib/blanks";
import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";
import { trackEvent } from "@/lib/events-client";
import type { TemplateVariant } from "@/lib/templates";
import { TemplateEditor } from "./template-editor";

export type PromptVariantKey = TemplateVariant;

export interface StoredPromptItem {
  title: string;
  promptText: string;
  variables?: PromptVariable[];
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
  isSignedIn: boolean;
  authBusy: boolean;
  onRequestSignIn: () => void;
  onEditAnswers: () => void;
  onEditIdea: () => void;
  onStartOver: () => void;
}

type CopyState = "idle" | "copied" | "error";

function PromptCard({
  domainId,
  meta,
  item,
  isSignedIn,
  authBusy,
  onRequestSignIn,
}: {
  domainId: string;
  meta: VariantMeta;
  item: StoredPromptItem;
  isSignedIn: boolean;
  authBusy: boolean;
  onRequestSignIn: () => void;
}) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const [showSaveEditor, setShowSaveEditor] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedTemplateId, setSavedTemplateId] = useState<string | null>(null);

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
      trackEvent({ name: "copy", domain: domainId, variant: meta.key });
    } catch {
      setCopyState("error");
    }
  }

  function handleSaveClick() {
    setSaveError(null);
    if (!isSignedIn) {
      setShowGuestPrompt((prev) => !prev);
      setShowSaveEditor(false);
      return;
    }
    setShowGuestPrompt(false);
    setShowSaveEditor((prev) => !prev);
  }

  async function handleSaveSubmit(payload: {
    title: string;
    body: string;
    variables: PromptVariable[];
  }) {
    setIsSaving(true);
    setSaveError(null);

    try {
      const response = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: domainId,
          variant: meta.key,
          title: payload.title,
          body: payload.body,
          variables: payload.variables,
        }),
      });

      const raw = await response.text();
      let parsed: { error?: unknown; template?: { id?: unknown } } | null = null;
      if (raw.trim().length > 0) {
        try {
          parsed = JSON.parse(raw) as {
            error?: unknown;
            template?: { id?: unknown };
          };
        } catch {
          parsed = null;
        }
      }

      if (!response.ok) {
        if (response.status === 401) {
          setShowSaveEditor(false);
          setShowGuestPrompt(true);
          return;
        }
        setSaveError(
          typeof parsed?.error === "string"
            ? parsed.error
            : "Could not save your template right now."
        );
        return;
      }

      const id =
        typeof parsed?.template?.id === "string" ? parsed.template.id : "saved";
      setSavedTemplateId(id);
      setShowSaveEditor(false);
      trackEvent({ name: "save", domain: domainId, variant: meta.key });
    } catch {
      setSaveError("Could not reach the server. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-950">{meta.label}</h2>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900 ring-1 ring-teal-200">
              {meta.badge}
            </span>
          </div>
          <p className="break-words text-sm font-medium text-slate-800">
            {item.title}
          </p>
          <p className="text-sm text-slate-600">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveClick}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {savedTemplateId ? "Save again" : "Save"}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex min-h-[44px] min-w-[96px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
              copyState === "copied"
                ? "bg-emerald-700 text-white"
                : "bg-teal-800 text-white hover:bg-teal-900"
            }`}
          >
            {copyState === "copied" ? "Copied!" : "Copy"}
          </button>
        </div>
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

      {savedTemplateId ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950"
        >
          <span className="font-medium">Saved to your library.</span>
          <Link
            href={
              savedTemplateId !== "saved"
                ? `/library/${savedTemplateId}`
                : "/library"
            }
            className="font-semibold text-emerald-900 underline hover:text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            Use in Library
          </Link>
        </div>
      ) : null}

      {showGuestPrompt && !isSignedIn ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex flex-col gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm leading-relaxed text-teal-950">
            Sign in with Google to save this template. Your generated prompts
            will stay right here when you return.
          </p>
          <button
            type="button"
            disabled={authBusy}
            onClick={onRequestSignIn}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {authBusy ? "Signing in..." : "Sign in with Google"}
          </button>
        </div>
      ) : null}

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <pre className="whitespace-pre-wrap break-words font-sans text-base leading-relaxed text-slate-900">
          {item.promptText}
        </pre>
      </div>

      {showSaveEditor && isSignedIn ? (
        <TemplateEditor
          heading={`Save "${meta.label}" to your library`}
          initialTitle={item.title}
          initialBody={item.promptText}
          existingVariables={item.variables ?? []}
          submitLabel="Save template"
          isSubmitting={isSaving}
          errorMessage={saveError}
          onCancel={() => {
            setShowSaveEditor(false);
            setSaveError(null);
          }}
          onSubmit={(payload) => void handleSaveSubmit(payload)}
        />
      ) : null}
    </article>
  );
}

export function ResultsScreen({
  domain,
  userType,
  results,
  isSignedIn,
  authBusy,
  onRequestSignIn,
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
          Pick one to copy into your AI chat tool, or save it as a reusable
          template. Replace any{" "}
          <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-sm text-slate-900">
            [blanks]
          </code>{" "}
          before sending.
        </p>
      </div>

      <div className="space-y-4">
        {VARIANT_META.map((meta) => (
          <PromptCard
            key={meta.key}
            domainId={domain.id}
            meta={meta}
            item={results[meta.key]}
            isSignedIn={isSignedIn}
            authBusy={authBusy}
            onRequestSignIn={onRequestSignIn}
          />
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
