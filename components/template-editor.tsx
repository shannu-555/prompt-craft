"use client";

import { useMemo, useRef, useState } from "react";
import {
  deriveVariablesFromBody,
  validateUserBlankName,
  type PromptVariable,
} from "@/lib/blanks";
import {
  MAX_TEMPLATE_BODY_LENGTH,
  MAX_TEMPLATE_TITLE_LENGTH,
} from "@/lib/templates";

interface TemplateEditorProps {
  heading: string;
  initialTitle: string;
  initialBody: string;
  existingVariables: ReadonlyArray<Partial<PromptVariable>>;
  submitLabel: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onSubmit: (payload: {
    title: string;
    body: string;
    variables: PromptVariable[];
  }) => void;
}

export function TemplateEditor({
  heading,
  initialTitle,
  initialBody,
  existingVariables,
  submitLabel,
  isSubmitting,
  errorMessage,
  onCancel,
  onSubmit,
}: TemplateEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [localHint, setLocalHint] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const derivedVariables = useMemo(
    () => deriveVariablesFromBody(body, existingVariables),
    [body, existingVariables]
  );

  function handleTurnSelectionIntoBlank() {
    setLocalHint(null);
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (start === end) {
      setLocalHint(
        "Highlight the words you want to turn into a [blank] inside the prompt text first."
      );
      el.focus();
      return;
    }

    const selectedSlice = body.slice(start, end);
    const leadingSpacesMatch = selectedSlice.match(/^\s*/);
    const trailingSpacesMatch = selectedSlice.match(/\s*$/);
    const leadingSpaces = leadingSpacesMatch ? leadingSpacesMatch[0] : "";
    const trailingSpaces = trailingSpacesMatch ? trailingSpacesMatch[0] : "";

    const check = validateUserBlankName(selectedSlice);
    if (!check.ok) {
      setLocalHint(check.error);
      el.focus();
      return;
    }

    const replacement = `${leadingSpaces}[${check.name}]${trailingSpaces}`;
    const nextBody = `${body.slice(0, start)}${replacement}${body.slice(end)}`;
    setBody(nextBody);
    setLocalHint(`Added [${check.name}] blank.`);

    const caretPos = start + replacement.length;
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caretPos, caretPos);
    });
  }

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    if (!trimmedTitle) {
      setValidationError("Please give your template a name.");
      return;
    }
    if (trimmedTitle.length > MAX_TEMPLATE_TITLE_LENGTH) {
      setValidationError(
        `Template name must be ${MAX_TEMPLATE_TITLE_LENGTH} characters or fewer.`
      );
      return;
    }
    if (!trimmedBody) {
      setValidationError("Template text cannot be empty.");
      return;
    }
    if (trimmedBody.length > MAX_TEMPLATE_BODY_LENGTH) {
      setValidationError(
        `Template text must be ${MAX_TEMPLATE_BODY_LENGTH} characters or fewer.`
      );
      return;
    }

    setValidationError(null);
    onSubmit({
      title: trimmedTitle,
      body: trimmedBody,
      variables: derivedVariables,
    });
  }

  const displayedError = validationError || errorMessage;

  return (
    <form
      onSubmit={handleFormSubmit}
      className="mt-4 space-y-4 rounded-2xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-950">{heading}</h3>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Cancel
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="template-title-input"
            className="text-sm font-semibold text-slate-900"
          >
            Template name
          </label>
          <span className="text-xs text-slate-500">
            {title.trim().length}/{MAX_TEMPLATE_TITLE_LENGTH}
          </span>
        </div>
        <input
          id="template-title-input"
          type="text"
          maxLength={MAX_TEMPLATE_TITLE_LENGTH}
          disabled={isSubmitting}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder="e.g. Weekly client update"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="template-body-input"
            className="text-sm font-semibold text-slate-900"
          >
            Prompt text
          </label>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleTurnSelectionIntoBlank}
            className="inline-flex min-h-[38px] items-center rounded-xl border border-teal-700 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Turn selection into [blank]
          </button>
        </div>

        <textarea
          ref={textareaRef}
          id="template-body-input"
          rows={6}
          maxLength={MAX_TEMPLATE_BODY_LENGTH}
          disabled={isSubmitting}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            if (validationError) setValidationError(null);
          }}
          className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-base leading-relaxed text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        />

        {localHint ? (
          <p
            role="status"
            aria-live="polite"
            className="text-xs font-medium text-teal-900"
          >
            {localHint}
          </p>
        ) : (
          <p className="text-xs text-slate-600">
            Tip: Highlight any words above and tap &ldquo;Turn selection into
            [blank]&rdquo; to make them easy to reuse.
          </p>
        )}
      </div>

      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
          Detected blanks ({derivedVariables.length})
        </p>
        {derivedVariables.length === 0 ? (
          <p className="text-sm text-slate-600">
            No [blanks] yet. Highlight words above to add one.
          </p>
        ) : (
          <ul className="space-y-1 text-sm text-slate-800">
            {derivedVariables.map((variable) => (
              <li key={variable.name} className="break-words">
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-950">
                  [{variable.name}]
                </code>{" "}
                <span className="text-slate-600">— {variable.hint}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {displayedError ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900"
        >
          {displayedError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          {isSubmitting ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
