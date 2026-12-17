"use client";

import type { DomainConfig, UserType } from "@/lib/domains";
import { USER_TYPE_OPTIONS } from "@/lib/domains";
import { DomainIcon } from "./domain-icon";

interface DomainScreenProps {
  domains: DomainConfig[];
  selectedDomainId: string | null;
  userType: UserType;
  onSelectDomain: (domainId: string) => void;
  onBack: () => void;
}

export function DomainScreen({
  domains,
  selectedDomainId,
  userType,
  onSelectDomain,
  onBack,
}: DomainScreenProps) {
  const userLabel = USER_TYPE_OPTIONS[userType].label;

  return (
    <section aria-labelledby="domain-heading" className="space-y-6">
      <div className="space-y-2">
        <h1
          id="domain-heading"
          className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
        >
          What do you want to do?
        </h1>
        <p className="text-base leading-relaxed text-slate-700">
          Pick the closest match. Examples below are tuned for{" "}
          <span className="font-medium text-slate-900">{userLabel}</span> mode.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {domains.map((domain) => {
          const isSelected = domain.id === selectedDomainId;
          const example = domain.examples[userType];

          return (
            <button
              key={domain.id}
              type="button"
              onClick={() => onSelectDomain(domain.id)}
              aria-pressed={isSelected}
              className={`group flex min-h-[48px] w-full flex-col items-start rounded-2xl border p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                isSelected
                  ? "border-teal-700 bg-teal-50/70 ring-1 ring-teal-700"
                  : "border-slate-200 bg-white hover:border-teal-600 hover:bg-slate-50/70"
              }`}
            >
              <div className="flex w-full items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isSelected
                      ? "bg-teal-800 text-white"
                      : "bg-slate-100 text-slate-800 group-hover:bg-teal-100 group-hover:text-teal-900"
                  }`}
                >
                  <DomainIcon name={domain.icon} className="h-5 w-5" />
                </span>
                <span className="text-lg font-semibold text-slate-950">
                  {domain.name}
                </span>
              </div>

              <p className="mt-3 text-base leading-relaxed text-slate-700">
                {domain.description}
              </p>

              <p className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-700">
                <span className="font-medium text-slate-900">Example:</span>{" "}
                {example.title}
              </p>
            </button>
          );
        })}
      </div>

      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Back to home
        </button>
      </div>
    </section>
  );
}
