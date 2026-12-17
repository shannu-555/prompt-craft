"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { DOMAINS, getDomainById, type UserType } from "@/lib/domains";
import { buildMockPrompts } from "@/lib/mock-prompts";
import { DomainScreen } from "./domain-screen";
import { HomeScreen } from "./home-screen";
import { IdeaScreen } from "./idea-screen";
import { QuestionsScreen } from "./questions-screen";
import { ResultsScreen } from "./results-screen";
import { StepProgress, type FlowStep } from "./step-progress";
import { UserTypeSwitch } from "./user-type-switch";

interface FlowData {
  userType: UserType;
  domainId: string | null;
  idea: string;
  answers: Record<string, string>;
}

interface ClientSnapshot {
  isHydrated: boolean;
  step: FlowStep;
  data: FlowData;
}

const STORAGE_KEY = "prompt-craft-phase2-state";

const DEFAULT_DATA: FlowData = {
  userType: "student",
  domainId: null,
  idea: "",
  answers: {},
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

  if (data.idea.trim().length === 0) {
    return "idea";
  }

  return requested;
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

    return { userType, domainId, idea, answers };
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

  useEffect(() => {
    const current = getClientSnapshot();
    const requested = parseStepFromSearch(window.location.search);
    if (
      current.step !== requested ||
      (window.location.search && requested === "home")
    ) {
      window.history.replaceState(
        { step: current.step },
        "",
        stepToUrl(current.step)
      );
    }
  }, []);

  const { isHydrated, step, data } = snapshot;
  const selectedDomain = getDomainById(data.domainId);
  const safeStep = resolveValidStep(step, data);

  const generatedCards = useMemo(() => {
    if (!selectedDomain || data.idea.trim().length === 0) {
      return [];
    }
    return buildMockPrompts({
      domain: selectedDomain,
      userType: data.userType,
      idea: data.idea,
      answers: data.answers,
    });
  }, [selectedDomain, data.userType, data.idea, data.answers]);

  function handleUserTypeChange(nextType: UserType) {
    const current = getClientSnapshot();
    commitSnapshot(
      { ...current.data, userType: nextType },
      current.step,
      false
    );
  }

  function navigateTo(nextStep: FlowStep) {
    const current = getClientSnapshot();
    commitSnapshot(current.data, nextStep, true);
  }

  function handleSelectDomain(domainId: string) {
    const current = getClientSnapshot();
    const nextData: FlowData = {
      ...current.data,
      domainId,
      answers: current.data.domainId === domainId ? current.data.answers : {},
    };
    commitSnapshot(nextData, "idea", true);
  }

  function handleIdeaChange(nextIdea: string) {
    const current = getClientSnapshot();
    commitSnapshot({ ...current.data, idea: nextIdea }, current.step, false);
  }

  function handleAnswerChange(questionId: string, value: string) {
    const current = getClientSnapshot();
    commitSnapshot(
      {
        ...current.data,
        answers: {
          ...current.data.answers,
          [questionId]: value,
        },
      },
      current.step,
      false
    );
  }

  function handleStartOver() {
    const current = getClientSnapshot();
    commitSnapshot(
      {
        userType: current.data.userType,
        domainId: null,
        idea: "",
        answers: {},
      },
      "home",
      true
    );
  }

  function canNavigateTo(target: Exclude<FlowStep, "home">): boolean {
    if (target === "domain") return true;
    if (!selectedDomain) return false;
    if (target === "idea") return true;
    return data.idea.trim().length > 0;
  }

  return (
    <div className="min-h-screen bg-[#f7f7f4] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => navigateTo("home")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 text-left text-lg font-bold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700"
            />
            Prompt Craft
          </button>

          <UserTypeSwitch
            value={data.userType}
            onChange={handleUserTypeChange}
            size="compact"
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        {!isHydrated ? (
          <div className="py-12 text-center text-base text-slate-600">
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
                onAnswerChange={handleAnswerChange}
                onBack={() => navigateTo("idea")}
                onSkip={() => navigateTo("results")}
                onGenerate={() => navigateTo("results")}
              />
            ) : null}

            {safeStep === "results" && selectedDomain ? (
              <ResultsScreen
                domain={selectedDomain}
                userType={data.userType}
                cards={generatedCards}
                onEditAnswers={() => navigateTo("questions")}
                onEditIdea={() => navigateTo("idea")}
                onStartOver={handleStartOver}
              />
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
