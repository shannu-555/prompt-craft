"use client";

import type { TemplateVariant } from "./templates";

const ANON_SESSION_KEY = "prompt-craft-anon-session-id";

export type AnalyticsEventName = "copy" | "save" | "reuse";

export function getAnonymousSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(ANON_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(ANON_SESSION_KEY, generated);
    return generated;
  } catch {
    return "anon_session_fallback";
  }
}

export function trackEvent(params: {
  name: AnalyticsEventName;
  domain?: string;
  variant?: TemplateVariant;
}): void {
  if (typeof window === "undefined") return;
  const anonymousSessionId = getAnonymousSessionId();

  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: params.name,
      domain: params.domain,
      variant: params.variant,
      anonymousSessionId,
    }),
    keepalive: true,
  }).catch(() => {
    // Event tracking is non-blocking; never disrupt user flow.
  });
}
