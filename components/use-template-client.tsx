"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deriveVariablesFromBody,
  fillTemplateBlanks,
  normalizeBlankName,
} from "@/lib/blanks";
import { getDomainById } from "@/lib/domains";
import { trackEvent } from "@/lib/events-client";
import type { SavedTemplate } from "@/lib/templates";
import { useBrowserAuth } from "@/lib/use-browser-auth";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

const FLOW_STORAGE_KEY = "prompt-craft-phase4-state";

function clearFlowStorage() {
  try {
    window.sessionStorage.removeItem(FLOW_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function UseTemplateClient({ templateId }: { templateId: string }) {
  const [templateOwnerId, setTemplateOwnerId] = useState<string | null>(null);
  const [template, setTemplate] = useState<SavedTemplate | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [values, setValues] = useState<Record<string, string>>({});
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const resetTemplateState = useCallback(() => {
    setTemplateOwnerId(null);
    setTemplate(null);
    setNotFound(false);
    setLoadError(null);
    setValues({});
    setCopyState("idle");
  }, []);

  const {
    authReady,
    isSignedIn,
    userId,
    authBusy,
    authNotice,
    clearAuthNotice,
    signInWithGoogle,
    signOut,
  } = useBrowserAuth({
    onSignedOut: () => {
      clearFlowStorage();
      resetTemplateState();
    },
    onUserChanged: () => {
      resetTemplateState();
    },
  });

  useEffect(() => {
    if (!authReady || !userId) {
      return;
    }

    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/templates/${templateId}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (response.status === 401) {
          setTemplateOwnerId(userId);
          setTemplate(null);
          setNotFound(false);
          setLoadError(null);
          return;
        }
        if (response.status === 404) {
          setTemplateOwnerId(userId);
          setTemplate(null);
          setNotFound(true);
          setLoadError(null);
          return;
        }

        const raw = await response.text();
        const parsed = raw
          ? (JSON.parse(raw) as { template?: SavedTemplate; error?: unknown })
          : null;

        if (!response.ok || !parsed?.template) {
          setTemplateOwnerId(userId);
          setNotFound(false);
          setLoadError(
            typeof parsed?.error === "string"
              ? parsed.error
              : "Could not load this template right now."
          );
          return;
        }

        setNotFound(false);
        setLoadError(null);
        setTemplateOwnerId(userId);
        setTemplate(parsed.template);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setTemplateOwnerId(userId);
        setLoadError("Could not load this template right now.");
      }
    }

    void load();
    return () => controller.abort();
  }, [authReady, userId, templateId, reloadNonce]);

  const isLoading = Boolean(authReady && userId && templateOwnerId !== userId);

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = window.setTimeout(() => {
      setCopyState("idle");
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const activeTemplate = useMemo(
    () => (userId && templateOwnerId === userId ? template : null),
    [userId, templateOwnerId, template]
  );

  const variables = useMemo(() => {
    if (!activeTemplate) return [];
    return deriveVariablesFromBody(activeTemplate.body, activeTemplate.variables);
  }, [activeTemplate]);

  const previewResult = useMemo(() => {
    if (!activeTemplate) {
      return { filledText: "", unfilledBlanks: [] as string[] };
    }
    return fillTemplateBlanks(activeTemplate.body, values, variables);
  }, [activeTemplate, values, variables]);

  async function handleCopyFinal() {
    if (!activeTemplate) return;
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(previewResult.filledText);
      setCopyState("copied");
      trackEvent({
        name: "reuse",
        domain: activeTemplate.domain,
        variant: activeTemplate.variant,
      });
    } catch {
      setCopyState("error");
    }
  }

  const returnPath = `/library/${encodeURIComponent(templateId)}`;
  const domainName = activeTemplate
    ? getDomainById(activeTemplate.domain)?.name ?? activeTemplate.domain
    : "";

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f4] text-slate-900">
      <SiteHeader
        activePage="library"
        authReady={authReady}
        isSignedIn={isSignedIn}
        authBusy={authBusy}
        onSignIn={() => void signInWithGoogle({ nextPath: returnPath })}
        onSignOut={() =>
          void signOut(() => {
            clearFlowStorage();
            resetTemplateState();
          })
        }
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {authNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={clearAuthNotice}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-amber-950 underline hover:bg-amber-100"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/library"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Back to Library
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            New prompt
          </Link>
        </div>

        {!authReady ? (
          <div className="min-h-[80vh] py-12 text-center text-base text-slate-600">
            Loading...
          </div>
        ) : !isSignedIn ? (
          <section
            aria-labelledby="use-signin-heading"
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
          >
            <div className="space-y-2">
              <h1
                id="use-signin-heading"
                className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
              >
                Sign in to see your templates
              </h1>
              <p className="text-base leading-relaxed text-slate-700">
                Sign in with Google to open and fill in your saved template.
              </p>
            </div>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signInWithGoogle({ nextPath: returnPath })}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-teal-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {authBusy ? "Signing in..." : "Sign in with Google"}
            </button>
          </section>
        ) : isLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-base text-slate-600"
          >
            Loading template...
          </div>
        ) : notFound ? (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
            <h1 className="text-2xl font-bold text-slate-950">
              Template not found
            </h1>
            <p className="text-base text-slate-700">
              This template may have been deleted or belongs to a different
              account.
            </p>
            <div>
              <Link
                href="/library"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white hover:bg-teal-900"
              >
                Back to Library
              </Link>
            </div>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm font-medium text-red-900">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setTemplateOwnerId(null);
                setLoadError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-700 bg-white px-4 py-2 text-sm font-semibold text-red-900 hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        ) : activeTemplate ? (
          <section aria-labelledby="use-template-heading" className="space-y-6">
            <div className="space-y-1">
              <p className="text-sm font-medium text-teal-800">{domainName}</p>
              <h1
                id="use-template-heading"
                className="break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
              >
                {activeTemplate.title}
              </h1>
              <p className="text-base text-slate-700">
                Fill in the blanks below to update your prompt live.
              </p>
            </div>

            {variables.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                This template has no [blanks] to fill in. You can copy it right
                away.
              </div>
            ) : (
              <div className="space-y-4">
                {variables.map((variable) => {
                  const key = normalizeBlankName(variable.name);
                  const inputId = `blank-${key}`;
                  const isLongField = key === "paste your text here";
                  const currentValue = values[key] ?? "";

                  return (
                    <div
                      key={key}
                      className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
                    >
                      <label
                        htmlFor={inputId}
                        className="block break-words text-base font-semibold text-slate-950"
                      >
                        [{variable.name}]
                      </label>
                      <p className="text-sm text-slate-700">{variable.hint}</p>
                      {isLongField ? (
                        <textarea
                          id={inputId}
                          rows={4}
                          value={currentValue}
                          onChange={(event) =>
                            setValues((prev) => ({
                              ...prev,
                              [key]: event.target.value,
                            }))
                          }
                          placeholder={`Example: ${variable.example}`}
                          className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-base leading-relaxed text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                        />
                      ) : (
                        <input
                          id={inputId}
                          type="text"
                          value={currentValue}
                          onChange={(event) =>
                            setValues((prev) => ({
                              ...prev,
                              [key]: event.target.value,
                            }))
                          }
                          placeholder={`Example: ${variable.example}`}
                          className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-950">
                  Live preview
                </h2>
                <button
                  type="button"
                  onClick={() => void handleCopyFinal()}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                    copyState === "copied"
                      ? "bg-emerald-700 text-white"
                      : "bg-teal-800 text-white hover:bg-teal-900"
                  }`}
                >
                  {copyState === "copied" ? "Copied!" : "Copy prompt"}
                </button>
              </div>

              {previewResult.unfilledBlanks.length > 0 ? (
                <p
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-950"
                >
                  <span className="font-semibold">Empty blanks left:</span>{" "}
                  {previewResult.unfilledBlanks
                    .map((blank) => `[${blank}]`)
                    .join(", ")}
                  . Fill them in above before copying, or replace them later.
                </p>
              ) : null}

              {copyState === "error" ? (
                <p
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-950"
                >
                  Could not copy automatically. Please select the preview text
                  below and copy it manually.
                </p>
              ) : null}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <pre className="whitespace-pre-wrap break-words font-sans text-base leading-relaxed text-slate-900">
                  {previewResult.filledText}
                </pre>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
