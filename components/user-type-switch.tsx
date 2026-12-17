"use client";

import type { UserType } from "@/lib/domains";

interface UserTypeSwitchProps {
  value: UserType;
  onChange: (next: UserType) => void;
  size?: "compact" | "regular";
}

const OPTIONS: { id: UserType; label: string }[] = [
  { id: "student", label: "Student" },
  { id: "professional", label: "Professional" },
];

export function UserTypeSwitch({
  value,
  onChange,
  size = "regular",
}: UserTypeSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Choose who you are writing for"
      className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-1"
    >
      {OPTIONS.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`min-h-[40px] rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
              size === "compact" ? "px-3 py-1.5 text-sm" : "px-4 py-2 text-base"
            } ${
              active
                ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                : "text-slate-700 hover:text-slate-900"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
