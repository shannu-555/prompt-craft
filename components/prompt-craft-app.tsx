"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PromptVariable } from "@/lib/blanks";
import { DOMAINS, getDomainById, type UserType } from "@/lib/domains";
import { useBrowserAuth } from "@/lib/use-browser-auth";
import { DomainScreen } from "./domain-screen";
import { HomeScreen } from "./home-screen";
import { IdeaScreen } from "./idea-screen";
import {
  QuestionsScreen,
  type ClientUsageSummary,
} from "./questions-screen";
import {
  ResultsScreen,
  type StoredPromptItem,
  type StoredPromptResults,
} from "./results-screen";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { StepProgress, type FlowStep } from "./step-progress";

interface FlowData {
  userType: UserType;
  domainId: string | null;
  idea: string;
  answers: Record<string, string>;
  results: StoredPromptResults | null;
}

interface ClientSnapshot {
  isHydrated: boolean;
  step: FlowStep;
  data: FlowData;
}

const STORAGE_KEY = "prompt-craft-phase4-state";
const MIN_IDEA_LENGTH = 5;
const MAX_IDEA_LENGTH = 2_000;

const DEFAULT_DATA: FlowData = {
  userType: "student",
  domainId: null,
  idea: "",
  answers: {},
  results: null,
};

const SERVER_SNAPSHOT: ClientSnapshot = {
  isHydrated: false,
  step: "home",
  data: DEFAULT_DATA,
};

let cachedClientSnapshot: ClientSnapshot | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function parseStepFromSearch(search: string): FlowStep {
  const params = new URLSearchParams(search);
  const value = params.get("step");
  if (
    value === "domain" ||
    value === "idea" ||
    value === "questions" ||
    value === "results"
  ) {
    return value;
  }
  return "home";
}

function stepToUrl(step: FlowStep): string {
  return step === "home" ? "/" : `/?step=${step}`;
}

function isIdeaValidLength(idea: string): boolean {
  const len = idea.trim().length;
  return len >= MIN_IDEA_LENGTH && len <= MAX_IDEA_LENGTH;
}

function resolveValidStep(requested: FlowStep, data: FlowData): FlowStep {
  if (requested === "home" || requested === "domain") {
    return requested;
  }

  const hasDomain = Boolean(getDomainById(data.domainId));
  if (!hasDomain) {
    return "home";
  }

  if (requested === "idea") {
    return "idea";
  }

  if (!isIdeaValidLength(data.idea)) {
    return "idea";
  }

  if (requested === "results" && !data.results) {
    return "questions";
  }

  return requested;
}

function sanitizePromptVariables(rawVars: unknown): PromptVariable[] {
  if (!Array.isArray(rawVars)) return [];
  const cleaned: PromptVariable[] = [];
  for (const item of rawVars) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as {
      name?: unknown;
      hint?: unknown;
      example?: unknown;
    };
    if (typeof candidate.name !== "string" || !candidate.name.trim()) continue;
    cleaned.push({
      name: candidate.name.trim(),
      hint: typeof candidate.hint === "string" ? candidate.hint.trim() : "",
      example:
        typeof candidate.example === "string" ? candidate.example.trim() : "",
    });
  }
  return cleaned;
}

function sanitizePromptItem(raw: unknown): StoredPromptItem | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as {
    title?: unknown;
    promptText?: unknown;
    variables?: unknown;
  };
  if (
    typeof candidate.title !== "string" ||
    candidate.title.trim().length === 0 ||
    typeof candidate.promptText !== "string" ||
    candidate.promptText.trim().length === 0
  ) {
    return null;
  }
  return {
    title: candidate.title,
    promptText: candidate.promptText,
    variables: sanitizePromptVariables(candidate.variables),
  };
}

function sanitizePromptResults(raw: unknown): StoredPromptResults | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as {
    quick?: unknown;
    detailed?: unknown;
    askFirst?: unknown;
  };
  const quick = sanitizePromptItem(candidate.quick);
  const detailed = sanitizePromptItem(candidate.detailed);
  const askFirst = sanitizePromptItem(candidate.askFirst);
  if (!quick || !detailed || !askFirst) {
    return null;
  }
  return { quick, detailed, askFirst };
}

function readStoredData(): FlowData {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DATA;
    const parsed = JSON.parse(raw) as Partial<FlowData>;

    const userType: UserType =
      parsed.userType === "professional" ? "professional" : "student";
    const domainId =
      typeof parsed.domainId === "string" && getDomainById(parsed.domainId)
        ? parsed.domainId
        : null;
    const idea = typeof parsed.idea === "string" ? parsed.idea : "";
    const answers: Record<string, string> = {};
    if (parsed.answers && typeof parsed.answers === "object") {
      for (const [key, value] of Object.entries(parsed.answers)) {
        if (typeof value === "string") {
          answers[key] = value;
        }
      }
    }
    const results = sanitizePromptResults(parsed.results);

    return { userType, domainId, idea, answers, results };
  } catch {
    return DEFAULT_DATA;
  }
}

function writeStoredData(data: FlowData): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage write errors in restricted browsing modes.
  }
}

function clearStoredData(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage clear errors in restricted browsing modes.
  }
}

function getClientSnapshot(): ClientSnapshot {
  if (cachedClientSnapshot) {
    return cachedClientSnapshot;
  }
  const stored = readStoredData();
  const requested = parseStepFromSearch(window.location.search);
  const validStep = resolveValidStep(requested, stored);
  cachedClientSnapshot = {
    isHydrated: true,
    step: validStep,
    data: stored,
  };
  return cachedClientSnapshot;
}

function getServerSnapshot(): ClientSnapshot {
  return SERVER_SNAPSHOT;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  function handlePopState() {
    const current = getClientSnapshot();
    const requested = parseStepFromSearch(window.location.search);
    const validStep = resolveValidStep(requested, current.data);
    if (
      validStep !== requested ||
      (window.location.search && requested === "home")
    ) {
      window.history.replaceState({ step: validStep }, "", stepToUrl(validStep));
    }
    cachedClientSnapshot = {
      isHydrated: true,
      step: validStep,
      data: current.data,
    };
    emitChange();
  }

  window.addEventListener("popstate", handlePopState);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", handlePopState);
  };
}

function commitSnapshot(
  nextData: FlowData,
  nextStep: FlowStep,
  pushHistory: boolean
) {
  const current = getClientSnapshot();
  const validStep = resolveValidStep(nextStep, nextData);
  writeStoredData(nextData);
  cachedClientSnapshot = {
    isHydrated: true,
    step: validStep,
    data: nextData,
  };
  if (pushHistory && validStep !== current.step) {
    window.history.pushState({ step: validStep }, "", stepToUrl(validStep));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  emitChange();
}

export function PromptCraftApp() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [usage, setUsage] = useState<ClientUsageSummary | null>(null);
  const [usageRefreshTick, setUsageRefreshTick] = useState(0);

  const isGeneratingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSkipModeRef = useRef(false);

  function abortActiveRequest() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isGeneratingRef.current = false;
    setIsGenerating(false);
  }

  function resetOnSignOut() {
    abortActiveRequest();
    setGenerateError(null);
    clearStoredData();
    const currentSnapshot = getClientSnapshot();
    commitSnapshot(
      {
        ...DEFAULT_DATA,
        userType: currentSnapshot.data.userType,
      },
      "home",
      true
    );
    setUsageRefreshTick((t) => t + 1);
  }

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
    onSignedOut: resetOnSignOut,
    onUserChanged: () => {
      setUsageRefreshTick((t) => t + 1);
    },
  });

  const refreshUsage = useCallback(() => {
    setUsageRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const controller = new AbortController();

    async function loadUsage() {
      try {
        const response = await fetch("/api/usage", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || controller.signal.aborted) {
          return;
        }
        const raw = await response.text();
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<ClientUsageSummary>;
        if (
          parsed.generate &&
          typeof parsed.generate.remaining === "number" &&
          typeof parsed.generate.limit === "number" &&
          parsed.test &&
          typeof parsed.test.remaining === "number" &&
          typeof parsed.test.limit === "number" &&
          typeof parsed.resetLabel === "string"
        ) {
          setUsage({
            isSignedIn: Boolean(parsed.isSignedIn),
            generate: parsed.generate,
            test: parsed.test,
            resetLabel: parsed.resetLabel,
          });
        }
      } catch {
        // Usage display never blocks page rendering if /api/usage fails.
      }
    }

    void loadUsage();
    return () => controller.abort();
  }, [authReady, userId, usageRefreshTick]);

  useEffect(() => {
    const current = getClientSnapshot();
    const searchParams = new URLSearchParams(window.location.search);
    const hasAuthError = searchParams.has("auth_error");
    const requested = parseStepFromSearch(window.location.search);

    if (
      hasAuthError ||
      current.step !== requested ||
      (window.location.search && requested === "home")
    ) {
      window.history.replaceState(
        { step: current.step },
        "",
        stepToUrl(current.step)
      );
    }

    function handlePopStateAbort() {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      isGeneratingRef.current = false;
      setIsGenerating(false);
      setGenerateError(null);
    }

    window.addEventListener("popstate", handlePopStateAbort);
    return () => {
      window.removeEventListener("popstate", handlePopStateAbort);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  const { isHydrated, step, data } = snapshot;
  const selectedDomain = getDomainById(data.domainId);
  const safeStep = resolveValidStep(step, data);

  function handleUserTypeChange(nextType: UserType) {
    abortActiveRequest();
    setGenerateError(null);
    const current = getClientSnapshot();
    commitSnapshot(
      {
        ...current.data,
        userType: nextType,
        results:
          current.data.userType === nextType ? current.data.results : null,
      },
      current.step,
      false
    );
  }

  function navigateTo(nextStep: FlowStep) {
    abortActiveRequest();
    setGenerateError(null);
    const current = getClientSnapshot();
    commitSnapshot(current.data, nextStep, true);
  }

  function handleSelectDomain(domainId: string) {
    abortActiveRequest();
    setGenerateError(null);
    const current = getClientSnapshot();
    const isSameDomain = current.data.domainId === domainId;
    const nextData: FlowData = {
      ...current.data,
      domainId,
      answers: isSameDomain ? current.data.answers : {},
      results: isSameDomain ? current.data.results : null,
    };
    commitSnapshot(nextData, "idea", true);
  }

  function handleIdeaChange(nextIdea: string) {
    setGenerateError(null);
    const current = getClientSnapshot();
    commitSnapshot(
      {
        ...current.data,
        idea: nextIdea,
        results: current.data.idea === nextIdea ? current.data.results : null,
      },
      current.step,
      false
    );
  }

  function handleAnswerChange(questionId: string, value: string) {
    setGenerateError(null);
    const current = getClientSnapshot();
    const prevValue = current.data.answers[questionId] ?? "";
    commitSnapshot(
      {
        ...current.data,
        answers: {
          ...current.data.answers,
          [questionId]: value,
        },
        results: prevValue === value ? current.data.results : null,
      },
      current.step,
      false
    );
  }

  function handleStartOver() {
    abortActiveRequest();
    setGenerateError(null);
    const current = getClientSnapshot();
    commitSnapshot(
      {
        userType: current.data.userType,
        domainId: null,
        idea: "",
        answers: {},
        results: null,
      },
      "home",
      true
    );
  }

  async function runGeneration(skipQuestions: boolean) {
    if (isGeneratingRef.current) {
      return;
    }

    const current = getClientSnapshot();
    const domain = getDomainById(current.data.domainId);
    if (!domain || !isIdeaValidLength(current.data.idea)) {
      navigateTo("idea");
      return;
    }

    lastSkipModeRef.current = skipQuestions;
    isGeneratingRef.current = true;
    setIsGenerating(true);
    setGenerateError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const cleanAnswers: Record<string, string> = {};
    if (!skipQuestions) {
      for (const question of domain.questions) {
        const val = current.data.answers[question.id]?.trim();
        if (val) {
          cleanAnswers[question.id] = val;
        }
      }
    }

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          domain: domain.id,
          userType: current.data.userType,
          idea: current.data.idea.trim(),
          answers: cleanAnswers,
        }),
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsedBody: unknown = null;
      if (rawText.trim().length > 0) {
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          parsedBody = null;
        }
      }

      if (controller.signal.aborted) {
        return;
      }

      if (!response.ok) {
        const errorObj =
          parsedBody && typeof parsedBody === "object"
            ? (parsedBody as {
                error?: unknown;
                requestId?: unknown;
                limitReached?: unknown;
                blocked?: unknown;
                usage?: { remaining?: unknown; limit?: unknown };
              })
            : null;
        const refSuffix =
          errorObj && typeof errorObj.requestId === "string"
            ? ` (Ref: ${errorObj.requestId})`
            : "";

        if (errorObj?.blocked) {
          if (
            errorObj.usage &&
            typeof errorObj.usage.remaining === "number" &&
            typeof errorObj.usage.limit === "number"
          ) {
            const nextRemaining = errorObj.usage.remaining;
            const nextLimit = errorObj.usage.limit;
            setUsage((prev) =>
              prev
                ? {
                    ...prev,
                    generate: { remaining: nextRemaining, limit: nextLimit },
                  }
                : prev
            );
          }
          setGenerateError(
            typeof errorObj.error === "string"
              ? errorObj.error
              : `We could not create prompts for this request.${refSuffix}`
          );
          refreshUsage();
          return;
        }

        if (response.status === 429 && errorObj?.limitReached) {
          setUsage((prev) =>
            prev
              ? { ...prev, generate: { ...prev.generate, remaining: 0 } }
              : prev
          );
          setGenerateError(
            typeof errorObj.error === "string"
              ? `${errorObj.error}${refSuffix}`
              : `Daily limit reached.${refSuffix}`
          );
          refreshUsage();
          return;
        }

        if (response.status === 429 || response.status === 503) {
          setGenerateError(
            `AI is busy, please try again in a moment.${refSuffix}`
          );
          refreshUsage();
          return;
        }

        if (errorObj && typeof errorObj.error === "string") {
          setGenerateError(`${errorObj.error}${refSuffix}`);
          return;
        }

        setGenerateError(
          `Could not create prompts right now. Please try again.${refSuffix}`
        );
        return;
      }

      const sanitizedResults = sanitizePromptResults(parsedBody);
      if (!sanitizedResults) {
        setGenerateError(
          "Could not create prompts right now. Please try again."
        );
        return;
      }

      const bodyWithUsage = parsedBody as {
        usage?: { remaining?: unknown; limit?: unknown };
      };
      if (
        bodyWithUsage.usage &&
        typeof bodyWithUsage.usage.remaining === "number" &&
        typeof bodyWithUsage.usage.limit === "number"
      ) {
        const nextRemaining = bodyWithUsage.usage.remaining;
        const nextLimit = bodyWithUsage.usage.limit;
        setUsage((prev) =>
          prev
            ? {
                ...prev,
                generate: { remaining: nextRemaining, limit: nextLimit },
              }
            : prev
        );
      }
      refreshUsage();

      const latest = getClientSnapshot();
      commitSnapshot(
        {
          ...latest.data,
          results: sanitizedResults,
        },
        "results",
        true
      );
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        return;
      }
      setGenerateError(
        "Could not reach the server. Please check your connection and try again."
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        isGeneratingRef.current = false;
        setIsGenerating(false);
      }
    }
  }

  function canNavigateTo(target: Exclude<FlowStep, "home">): boolean {
    if (target === "domain") return true;
    if (!selectedDomain) return false;
    if (target === "idea") return true;
    if (!isIdeaValidLength(data.idea)) return false;
    if (target === "questions") return true;
    return Boolean(data.results);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f4] text-slate-900">
      <SiteHeader
        activePage="home"
        authReady={authReady}
        isSignedIn={isSignedIn}
        authBusy={authBusy}
        userType={data.userType}
        onUserTypeChange={handleUserTypeChange}
        onBrandClick={() => navigateTo("home")}
        onSignIn={() =>
          void signInWithGoogle({
            userType: getClientSnapshot().data.userType,
          })
        }
        onSignOut={() => void signOut(resetOnSignOut)}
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
              className="rounded-lg px-2 py-1 text-xs font-semibold text-amber-950 underline hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {!isHydrated ? (
          <div className="min-h-[80vh] py-12 text-center text-base text-slate-600">
            Loading...
          </div>
        ) : (
          <>
            {safeStep !== "home" ? (
              <StepProgress
                currentStep={safeStep}
                canNavigateTo={canNavigateTo}
                onSelectStep={navigateTo}
              />
            ) : null}

            {safeStep === "home" ? (
              <HomeScreen
                userType={data.userType}
                onUserTypeChange={handleUserTypeChange}
                onStart={() => navigateTo("domain")}
              />
            ) : null}

            {safeStep === "domain" ? (
              <DomainScreen
                domains={DOMAINS}
                selectedDomainId={data.domainId}
                userType={data.userType}
                onSelectDomain={handleSelectDomain}
                onBack={() => navigateTo("home")}
              />
            ) : null}

            {safeStep === "idea" && selectedDomain ? (
              <IdeaScreen
                domain={selectedDomain}
                userType={data.userType}
                idea={data.idea}
                onIdeaChange={handleIdeaChange}
                onChangeDomain={() => navigateTo("domain")}
                onContinue={() => navigateTo("questions")}
              />
            ) : null}

            {safeStep === "questions" && selectedDomain ? (
              <QuestionsScreen
                domain={selectedDomain}
                userType={data.userType}
                answers={data.answers}
                isLoading={isGenerating}
                errorMessage={generateError}
                usage={usage}
                isSignedIn={isSignedIn}
                authBusy={authBusy}
                onRequestSignIn={() =>
                  void signInWithGoogle({
                    userType: getClientSnapshot().data.userType,
                  })
                }
                onAnswerChange={handleAnswerChange}
                onBack={() => navigateTo("idea")}
                onSkip={() => void runGeneration(true)}
                onGenerate={() => void runGeneration(false)}
                onRetry={() => void runGeneration(lastSkipModeRef.current)}
              />
            ) : null}

            {safeStep === "results" && selectedDomain && data.results ? (
              <ResultsScreen
                domain={selectedDomain}
                userType={data.userType}
                results={data.results}
                usage={usage}
                isSignedIn={isSignedIn}
                authBusy={authBusy}
                onRequestSignIn={() =>
                  void signInWithGoogle({
                    userType: getClientSnapshot().data.userType,
                  })
                }
                onRefreshUsage={refreshUsage}
                onUpdateTestUsage={(nextTestBucket) =>
                  setUsage((prev) =>
                    prev ? { ...prev, test: nextTestBucket } : prev
                  )
                }
                onEditAnswers={() => navigateTo("questions")}
                onEditIdea={() => navigateTo("idea")}
                onStartOver={handleStartOver}
              />
            ) : null}
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
