export const USAGE_LIMITS = {
  guest: {
    generatePerDay: 5,
    testPerDay: 3,
  },
  signedIn: {
    generatePerDay: 20,
    testPerDay: 10,
  },
  guestIpPerDay: {
    generatePerDay: 30,
    testPerDay: 15,
  },
  unknownIpPerDay: {
    generatePerDay: 100,
    testPerDay: 50,
    eventPerDay: 500,
    feedbackPerDay: 100,
  },
  globalPerDay: {
    generatePerDay: 500,
    testPerDay: 250,
  },
  globalUpstreamCallsPerDay: 1_500,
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
