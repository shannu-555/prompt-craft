export interface PromptVariable {
  name: string;
  hint: string;
  example: string;
}

export interface ExtractedBlank {
  key: string;
  displayName: string;
}

export const MAX_BLANK_LENGTH = 60;

const IGNORED_NON_BLANK_TOKENS = new Set([
  "citation",
  "citations",
  "citation needed",
  "source",
  "sources",
  "source needed",
  "sic",
  "ref",
  "refs",
  "footnote",
  "ellipsis",
  "...",
]);

export function stripOuterBrackets(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]") && trimmed.length > 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Canonical key for matching blanks across case, spaces, underscores, and hyphens.
 */
export function normalizeBlankName(raw: string): string {
  return stripOuterBrackets(raw)
    .replace(/[\s_-]+/g, " ")
    .trim()
    .toLowerCase();
}

function isDigitsOnlyBracket(collapsedText: string): boolean {
  return /^\d+(?:[\s,;-]+\d+)*$/.test(collapsedText);
}

function isIgnoredNonBlankToken(
  normKey: string,
  declaredKeys: ReadonlySet<string>
): boolean {
  if (declaredKeys.has(normKey)) {
    return false;
  }
  return IGNORED_NON_BLANK_TOKENS.has(normKey);
}

export function extractOrderedBlanks(
  promptText: string,
  declaredKeys: ReadonlySet<string> = new Set()
): ExtractedBlank[] {
  const ordered: ExtractedBlank[] = [];
  const seen = new Set<string>();
  const pattern = /\[([^[\]\r\n]+)\]/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(promptText)) !== null) {
    const collapsed = match[1].replace(/\s+/g, " ").trim();
    if (!collapsed || collapsed.length > MAX_BLANK_LENGTH) {
      continue;
    }
    if (isDigitsOnlyBracket(collapsed)) {
      continue;
    }

    const key = normalizeBlankName(collapsed);
    if (!key || isIgnoredNonBlankToken(key, declaredKeys)) {
      continue;
    }
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    ordered.push({ key, displayName: collapsed });
  }

  return ordered;
}

export function extractBlanksFromPrompt(
  promptText: string,
  declaredVariablesNormalized: ReadonlySet<string> = new Set()
): Set<string> {
  const normalizedDeclared = new Set<string>();
  for (const key of declaredVariablesNormalized) {
    const norm = normalizeBlankName(key);
    if (norm) {
      normalizedDeclared.add(norm);
    }
  }
  return new Set(
    extractOrderedBlanks(promptText, normalizedDeclared).map(
      (blank) => blank.key
    )
  );
}

export function defaultHintForBlank(key: string, displayName: string): string {
  if (key === "paste your text here") {
    return "Paste the full text you want to work on";
  }
  return `Fill in ${displayName}`;
}

export function defaultExampleForBlank(
  key: string,
  displayName: string
): string {
  if (key === "paste your text here") {
    return "Paste your draft or notes here";
  }
  return `Your ${displayName}`;
}

/**
 * Derives the final variables list from [blanks] found in promptText,
 * preserving existing hints and examples for matching blanks and giving
 * newly created blanks short defaults.
 */
export function deriveVariablesFromBody(
  promptText: string,
  existingHints: ReadonlyArray<Partial<PromptVariable>> = []
): PromptVariable[] {
  const hintMap = new Map<string, { hint: string; example: string }>();
  for (const item of existingHints) {
    if (typeof item.name !== "string") continue;
    const key = normalizeBlankName(item.name);
    if (!key || hintMap.has(key)) continue;
    hintMap.set(key, {
      hint: typeof item.hint === "string" ? item.hint.trim() : "",
      example: typeof item.example === "string" ? item.example.trim() : "",
    });
  }

  const declaredKeys = new Set(hintMap.keys());
  const extracted = extractOrderedBlanks(promptText, declaredKeys);

  return extracted.map((blank) => {
    const matched = hintMap.get(blank.key);
    return {
      name: blank.displayName,
      hint:
        matched && matched.hint.length > 0
          ? matched.hint
          : defaultHintForBlank(blank.key, blank.displayName),
      example:
        matched && matched.example.length > 0
          ? matched.example
          : defaultExampleForBlank(blank.key, blank.displayName),
    };
  });
}

/**
 * Validates a user-created blank name (1-60 chars, trimmed, no brackets or line breaks).
 */
export function validateUserBlankName(
  raw: string
): { ok: true; name: string } | { ok: false; error: string } {
  if (/[\r\n]/.test(raw)) {
    return {
      ok: false,
      error: "Select text on a single line (no line breaks).",
    };
  }
  if (raw.includes("[") || raw.includes("]")) {
    return {
      ok: false,
      error: "Blank names cannot contain [ or ] brackets.",
    };
  }
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: "Highlight at least one word to turn into a [blank].",
    };
  }
  if (trimmed.length > MAX_BLANK_LENGTH) {
    return {
      ok: false,
      error: `Keep blank names to ${MAX_BLANK_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, name: trimmed };
}

export interface FillTemplateResult {
  filledText: string;
  unfilledBlanks: string[];
}

/**
 * Replaces every [blank] occurrence in a single pass so special characters
 * ($&, $1, brackets, Unicode) in user values are preserved literally.
 */
export function fillTemplateBlanks(
  body: string,
  valuesByBlank: Record<string, string>,
  declaredVariables: ReadonlyArray<Partial<PromptVariable>> = []
): FillTemplateResult {
  const normalizedValues = new Map<string, string>();
  for (const [rawKey, rawVal] of Object.entries(valuesByBlank)) {
    if (typeof rawVal !== "string") continue;
    const key = normalizeBlankName(rawKey);
    if (!key) continue;
    normalizedValues.set(key, rawVal);
  }

  const declaredKeys = new Set<string>();
  for (const item of declaredVariables) {
    if (typeof item.name !== "string") continue;
    const key = normalizeBlankName(item.name);
    if (key) declaredKeys.add(key);
  }
  for (const key of normalizedValues.keys()) {
    declaredKeys.add(key);
  }

  const unfilledOrdered: string[] = [];
  const seenUnfilled = new Set<string>();

  const filledText = body.replace(
    /\[([^[\]\r\n]+)\]/g,
    (fullMatch, rawInner: string) => {
      const collapsed = rawInner.replace(/\s+/g, " ").trim();
      if (!collapsed || collapsed.length > MAX_BLANK_LENGTH) {
        return fullMatch;
      }
      if (isDigitsOnlyBracket(collapsed)) {
        return fullMatch;
      }

      const key = normalizeBlankName(collapsed);
      if (!key || isIgnoredNonBlankToken(key, declaredKeys)) {
        return fullMatch;
      }

      const value = normalizedValues.get(key);
      if (value !== undefined && value.trim().length > 0) {
        return value;
      }

      if (!seenUnfilled.has(key)) {
        seenUnfilled.add(key);
        unfilledOrdered.push(collapsed);
      }
      return fullMatch;
    }
  );

  return {
    filledText,
    unfilledBlanks: unfilledOrdered,
  };
}
