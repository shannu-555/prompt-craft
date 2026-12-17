"use client";

export type FlowStep = "home" | "domain" | "idea" | "questions" | "results";

interface StepProgressProps {
  currentStep: Exclude<FlowStep, "home">;
  canNavigateTo: (step: Exclude<FlowStep, "home">) => boolean;
  onSelectStep: (step: Exclude<FlowStep, "home">) => void;
}

const STEPS: { id: Exclude<FlowStep, "home">; label: string; number: number }[] = [
  { id: "domain", label: "Domain", number: 1 },
  { id: "idea", label: "Idea", number: 2 },
  { id: "questions", label: "Questions", number: 3 },
  { id: "results", label: "Results", number: 4 },
];

export function StepProgress({
  currentStep,
  canNavigateTo,
  onSelectStep,
}: StepProgressProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <nav aria-label="Progress" className="mb-6">
      <ol className="grid grid-cols-4 gap-1.5 sm:gap-3">
        {STEPS.map((step, index) => {
          const isCurrent = step.id === currentStep;
          const isComplete = index < currentIndex;
          const isClickable = !isCurrent && canNavigateTo(step.id);

          const baseClasses =
            "flex w-full flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-colors min-h-[52px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700";

          const stateClasses = isCurrent
            ? "border-teal-700 bg-teal-50 text-teal-950 font-semibold"
            : isComplete
              ? "border-slate-300 bg-white text-slate-900 hover:border-teal-600"
              : "border-slate-200 bg-slate-50 text-slate-500";

          if (isClickable) {
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStep(step.id)}
                  className={`${baseClasses} ${stateClasses} cursor-pointer`}
                >
                  <span className="text-xs font-medium text-teal-800">
                    Step {step.number}
                  </span>
                  <span className="text-xs sm:text-sm">{step.label}</span>
                </button>
              </li>
            );
          }

          return (
            <li key={step.id}>
              <div
                aria-current={isCurrent ? "step" : undefined}
                className={`${baseClasses} ${stateClasses}`}
              >
                <span className="text-xs font-medium">Step {step.number}</span>
                <span className="text-xs sm:text-sm">{step.label}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
