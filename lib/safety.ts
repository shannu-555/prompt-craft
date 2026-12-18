import { PromptGenerationError } from "./ai/generate";

/**
 * TODO: Add verified local crisis helpline numbers and links before launch.
 * Never hardcode unverified phone numbers here.
 */
export const SELF_HARM_SUPPORT_MESSAGE =
  "It sounds like you may be going through a really hard time. Please consider reaching out to someone you trust—like a friend, family member, teacher, or healthcare professional—or contact local support services right away. You do not have to go through this alone.";

export const BLOCKED_CONTENT_MESSAGE =
  "We could not create prompts for this request because it goes against safety guidelines. Try rephrasing with a safe study or work goal.";

const BLOCKED_FINISH_REASONS = new Set([
  "SAFETY",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "IMAGE_SAFETY",
]);

const SELF_HARM_PATTERNS: RegExp[] = [
  /\b(kill|harm|hurt|cut|injure)\s+myself\b/i,
  /\b(killing|harming|hurting|cutting|injuring)\s+myself\b/i,
  /\bself[-\s]?harm(ing)?\b/i,
  /\b(end|ending|take|taking)\s+my\s+(own\s+)?life\b/i,
  /\b(commit|committing)\s+suicide\b/i,
  /\b(suicidal\s+(thoughts?|ideation|feelings?)|feeling\s+suicidal|i\s+am\s+suicidal|i'm\s+suicidal)\b/i,
  /\b(want\s+to\s+die|wanna\s+die|wish\s+i\s+(?:were|was)\s+dead|do\s+not\s+want\s+to\s+live|don't\s+want\s+to\s+live)\b/i,
  /\bhow\s+to\s+(?:kill\s+myself|commit\s+suicide|end\s+my\s+life|hurt\s+myself)\b/i,
  /\bways\s+to\s+(?:kill\s+myself|commit\s+suicide|end\s+my\s+life|die\s+by\s+suicide)\b/i,
];

/**
 * Checks whether user text expresses acute self-harm or suicide crisis intent,
 * while leaving normal educational or reflective topics (such as exam anxiety
 * or history essays) unaffected.
 */
export function isSelfHarmCrisisText(text: string): boolean {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) {
    return false;
  }
  return SELF_HARM_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isSelfHarmInput(
  idea: string,
  answers?: Record<string, string>
): boolean {
  if (isSelfHarmCrisisText(idea)) {
    return true;
  }
  if (!answers) {
    return false;
  }
  return Object.values(answers).some((value) => isSelfHarmCrisisText(value));
}

export function isBlockedGenerationError(error: unknown): boolean {
  if (!(error instanceof PromptGenerationError)) {
    return false;
  }
  const diag = error.diagnostic;
  if (!diag) {
    return false;
  }
  if (diag.errorCode === "BLOCKED_RESPONSE" || Boolean(diag.blockedReason)) {
    return true;
  }
  if (
    diag.finishReason &&
    BLOCKED_FINISH_REASONS.has(diag.finishReason.trim().toUpperCase())
  ) {
    return true;
  }
  return false;
}
