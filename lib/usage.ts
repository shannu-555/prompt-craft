import "server-only";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "./db/admin";
import { createSupabaseServerClient } from "./db/server";
import {
  GUEST_COOKIE_MAX_AGE_SECONDS,
  GUEST_COOKIE_NAME,
  USAGE_LIMITS,
  USAGE_RESET_LABEL,
} from "./limits";

export type UsageKind = "generate" | "test";
export type UsageScope = "user" | "ip" | "global";

export interface UsageScopeEntry {
  scope: UsageScope;
  key: string;
  limit: number;
}

export interface UsageIdentity {
  isSignedIn: boolean;
  userKey: string;
  ipKey: string | null;
  newGuestCookieValue: string | null;
}

export interface UsageReservation {
  keys: string[];
  kind: UsageKind;
  refunded: boolean;
}

export type ReserveUsageResult =
  | {
      allowed: true;
      reservation: UsageReservation;
      remaining: number;
      limit: number;
    }
  | {
      allowed: false;
      blockedScope: UsageScope;
      remaining: 0;
      limit: number;
    };

export interface UsageSummary {
  isSignedIn: boolean;
  generate: { remaining: number; limit: number };
  test: { remaining: number; limit: number };
  resetAt: string;
  resetLabel: string;
}

export class UsageServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageServiceError";
  }
}

const IST_OFFSET_MS = 330 * 60 * 1000;

export function getNextIndiaMidnightIso(now = new Date()): string {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const nextMidnightUtcMs =
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate() + 1,
      0,
      0,
      0,
      0
    ) - IST_OFFSET_MS;
  return new Date(nextMidnightUtcMs).toISOString();
}

export function getUsageHashSecret(): string {
  const secret = process.env.USAGE_HASH_SECRET?.trim() ?? "";
  if (!secret) {
    throw new UsageServiceError(
      "Missing USAGE_HASH_SECRET environment variable on the server."
    );
  }
  return secret;
}

export function signGuestId(rawId: string, secret: string): string {
  const signature = crypto
    .createHmac("sha256", secret)
    .update(rawId)
    .digest("hex");
  return `${rawId}.${signature}`;
}

export function verifySignedGuestCookie(
  cookieValue: string | undefined,
  secret: string
): string | null {
  if (!cookieValue) return null;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return null;

  const [rawId, providedSig] = parts;
  if (!/^[a-f0-9]{32}$/.test(rawId) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(rawId)
    .digest("hex");

  const providedBuf = Buffer.from(providedSig, "hex");
  const expectedBuf = Buffer.from(expectedSig, "hex");
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return rawId;
}

export function hashUsageValue(
  prefix: string,
  raw: string,
  secret: string
): string {
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${prefix}:${raw}`)
    .digest("hex");
  return `${prefix}:${digest}`;
}

export function shouldEnforceIpAndGlobalLimits(): boolean {
  if (process.env.NODE_ENV === "production") {
    return true;
  }
  return process.env.LIMITS_STRICT === "true";
}

export function extractTrustedClientIp(request: NextRequest): string | null {
  const vercelForwarded = request.headers
    .get("x-vercel-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  if (vercelForwarded) {
    return vercelForwarded;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const isVercel =
    process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
  if (isVercel) {
    return null;
  }

  return "127.0.0.1";
}

export function attachGuestCookieIfNeeded(
  response: NextResponse,
  identity: UsageIdentity
): void {
  if (!identity.newGuestCookieValue) return;
  response.cookies.set(GUEST_COOKIE_NAME, identity.newGuestCookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
  });
}

export async function resolveUsageIdentity(
  request: NextRequest
): Promise<UsageIdentity> {
  const secret = getUsageHashSecret();

  let userId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  if (userId) {
    return {
      isSignedIn: true,
      userKey: hashUsageValue("u", userId, secret),
      ipKey: null,
      newGuestCookieValue: null,
    };
  }

  const existingCookie = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  let guestId = verifySignedGuestCookie(existingCookie, secret);
  let newGuestCookieValue: string | null = null;

  if (!guestId) {
    guestId = crypto.randomBytes(16).toString("hex");
    newGuestCookieValue = signGuestId(guestId, secret);
  }

  const rawIp = extractTrustedClientIp(request);
  const ipKey = rawIp ? hashUsageValue("ip", rawIp, secret) : null;

  return {
    isSignedIn: false,
    userKey: hashUsageValue("g", guestId, secret),
    ipKey,
    newGuestCookieValue,
  };
}

export function buildScopeEntries(
  identity: UsageIdentity,
  kind: UsageKind
): UsageScopeEntry[] {
  const entries: UsageScopeEntry[] = [];

  const userLimit = identity.isSignedIn
    ? kind === "generate"
      ? USAGE_LIMITS.signedIn.generatePerDay
      : USAGE_LIMITS.signedIn.testPerDay
    : kind === "generate"
      ? USAGE_LIMITS.guest.generatePerDay
      : USAGE_LIMITS.guest.testPerDay;

  entries.push({
    scope: "user",
    key: identity.userKey,
    limit: userLimit,
  });

  if (shouldEnforceIpAndGlobalLimits()) {
    if (!identity.isSignedIn && identity.ipKey) {
      entries.push({
        scope: "ip",
        key: identity.ipKey,
        limit:
          kind === "generate"
            ? USAGE_LIMITS.guestIpPerDay.generatePerDay
            : USAGE_LIMITS.guestIpPerDay.testPerDay,
      });
    }

    entries.push({
      scope: "global",
      key: "global:all",
      limit:
        kind === "generate"
          ? USAGE_LIMITS.globalPerDay.generatePerDay
          : USAGE_LIMITS.globalPerDay.testPerDay,
    });
  }

  return entries;
}

export async function reserveUsageSlot(
  identity: UsageIdentity,
  kind: UsageKind
): Promise<ReserveUsageResult> {
  const entries = buildScopeEntries(identity, kind);
  const userLimit = entries[0].limit;
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin.rpc("reserve_usage", {
    p_keys: entries.map((e) => e.key),
    p_limits: entries.map((e) => e.limit),
    p_scopes: entries.map((e) => e.scope),
    p_kind: kind,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    throw new UsageServiceError("Could not verify daily usage limit.");
  }

  const row = data[0] as {
    allowed?: unknown;
    blocked_scope?: unknown;
    remaining?: unknown;
  };

  if (!row.allowed) {
    const scope =
      row.blocked_scope === "ip" || row.blocked_scope === "global"
        ? row.blocked_scope
        : "user";
    return {
      allowed: false,
      blockedScope: scope,
      remaining: 0,
      limit: userLimit,
    };
  }

  const remaining =
    typeof row.remaining === "number" && Number.isFinite(row.remaining)
      ? Math.max(0, row.remaining)
      : 0;

  return {
    allowed: true,
    reservation: {
      keys: entries.map((e) => e.key),
      kind,
      refunded: false,
    },
    remaining,
    limit: userLimit,
  };
}

export async function refundUsageOnce(
  reservation: UsageReservation | null
): Promise<void> {
  if (!reservation || reservation.refunded) {
    return;
  }
  reservation.refunded = true;

  try {
    const admin = createSupabaseAdminClient();
    await admin.rpc("refund_usage", {
      p_keys: reservation.keys,
      p_kind: reservation.kind,
    });
  } catch {
    // Refund failures must not crash error responses.
  }
}

export async function reserveFeedbackSessionSlot(
  identity: UsageIdentity
): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const feedbackKey = `fb:${identity.userKey}`;

  const { data, error } = await admin.rpc("reserve_usage", {
    p_keys: [feedbackKey],
    p_limits: [USAGE_LIMITS.feedbackPerSessionPerDay],
    p_scopes: ["user"],
    p_kind: "feedback",
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    throw new UsageServiceError("Could not verify feedback session limit.");
  }

  const row = data[0] as { allowed?: unknown };
  return Boolean(row.allowed);
}

export async function getUsageSummary(
  identity: UsageIdentity
): Promise<UsageSummary> {
  const generateScopes = buildScopeEntries(identity, "generate");
  const testScopes = buildScopeEntries(identity, "test");
  const allKeys = Array.from(
    new Set([
      ...generateScopes.map((s) => s.key),
      ...testScopes.map((s) => s.key),
    ])
  );

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("get_usage_counts", {
    p_keys: allKeys,
  });

  if (error) {
    throw new UsageServiceError("Could not load daily usage.");
  }

  const countsByKey = new Map<
    string,
    { generateCount: number; testCount: number }
  >();
  if (Array.isArray(data)) {
    for (const rawRow of data) {
      const row = rawRow as {
        usage_key?: unknown;
        generate_count?: unknown;
        test_count?: unknown;
      };
      if (typeof row.usage_key === "string") {
        countsByKey.set(row.usage_key, {
          generateCount:
            typeof row.generate_count === "number" ? row.generate_count : 0,
          testCount: typeof row.test_count === "number" ? row.test_count : 0,
        });
      }
    }
  }

  const computeRemaining = (
    scopes: UsageScopeEntry[],
    kind: UsageKind
  ): number => {
    let minRem = Infinity;
    for (const scope of scopes) {
      const counts = countsByKey.get(scope.key);
      const used = counts
        ? kind === "generate"
          ? counts.generateCount
          : counts.testCount
        : 0;
      minRem = Math.min(minRem, Math.max(0, scope.limit - used));
    }
    return Number.isFinite(minRem) ? minRem : 0;
  };

  return {
    isSignedIn: identity.isSignedIn,
    generate: {
      remaining: computeRemaining(generateScopes, "generate"),
      limit: generateScopes[0].limit,
    },
    test: {
      remaining: computeRemaining(testScopes, "test"),
      limit: testScopes[0].limit,
    },
    resetAt: getNextIndiaMidnightIso(),
    resetLabel: USAGE_RESET_LABEL,
  };
}

export function formatLimitExceededMessage(params: {
  kind: UsageKind;
  blockedScope: UsageScope;
  isSignedIn: boolean;
}): string {
  if (params.blockedScope === "global") {
    return `We're at capacity today. Limits reset at ${USAGE_RESET_LABEL}.`;
  }
  if (params.blockedScope === "ip") {
    return `Too many requests from this network today. Resets at ${USAGE_RESET_LABEL}.`;
  }
  const actionLabel = params.kind === "generate" ? "prompt creations" : "tests";
  if (!params.isSignedIn) {
    return `You've used all your guest ${actionLabel} for today. Resets at ${USAGE_RESET_LABEL}, or sign in with Google for higher daily limits.`;
  }
  return `You've reached today's ${actionLabel} limit. Resets at ${USAGE_RESET_LABEL}.`;
}
