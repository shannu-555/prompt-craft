// Google's Gemini API free tier daily request limit for the configured model.
// Update this constant if the model or Google Cloud billing plan changes.
export const GEMINI_FREE_TIER_RPD = 500;

// The Gemini free tier allows 15 requests/minute and 500 requests/day per Google project.
// Because Prompt Craft resets daily counters at midnight India time (IST) while Google
// resets on a different daily schedule, globalUpstreamCallsPerDay must stay at or below
// half of Google's daily quota (500 / 2 = 250), and retries count as separate upstream calls.
export const USAGE_LIMITS = {
  guest: {
    generatePerDay: 5,
    testPerDay: 3,
  },
  signedIn: {
    generatePerDay: 10,
    testPerDay: 5,
  },
  guestIpPerDay: {
    generatePerDay: 15,
    testPerDay: 8,
  },
  unknownIpPerDay: {
    generatePerDay: 40,
    testPerDay: 20,
    eventPerDay: 500,
    feedbackPerDay: 100,
  },
  globalPerDay: {
    generatePerDay: 140,
    testPerDay: 50,
  },
  globalUpstreamCallsPerDay: 240,
  refundsPerIdentityPerDay: 10,
  feedbackPerSessionPerDay: 20,
  feedbackIpPerDay: 40,
  globalFeedbackPerDay: 500,
  eventsPerIdentityPerDay: 200,
  eventsIpPerDay: 400,
  globalEventsPerDay: 5_000,
  testPrompt: {
    minChars: 5,
    maxChars: 4_000,
    maxOutputTokens: 256,
    maxOutputChars: 1_200,
    timeoutMs: 20_000,
  },
} as const;

export const USAGE_TIMEZONE = "Asia/Kolkata";
export const USAGE_RESET_LABEL = "12:00 AM IST (India time)";
export const GUEST_COOKIE_NAME = "pc_gid";
export const GUEST_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
export const FEEDBACK_EDIT_WINDOW_HOURS = 24;
export const DATA_RETENTION_DAYS = 90;
