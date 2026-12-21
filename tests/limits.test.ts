import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PromptGenerationError } from "@/lib/ai/generate";
import { GEMINI_FREE_TIER_RPD, USAGE_LIMITS } from "@/lib/limits";

const mockRpc = vi.fn();
const mockAdminFrom = vi.fn();
const mockGetUser = vi.fn();
const mockRunPromptSampleTest = vi.fn();

vi.mock("@/lib/db/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: mockRpc,
    from: mockAdminFrom,
  }),
}));

vi.mock("@/lib/db/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock("@/lib/ai/test-prompt", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/test-prompt")>(
    "@/lib/ai/test-prompt"
  );
  return {
    ...actual,
    runPromptSampleTest: (
      ...args: Parameters<typeof actual.runPromptSampleTest>
    ) => mockRunPromptSampleTest(...args),
  };
});

import { POST as feedbackPOST } from "@/app/api/feedback/route";
import { POST as testPOST } from "@/app/api/test/route";
import { GET as usageGET } from "@/app/api/usage/route";
import {
  buildScopeEntries,
  extractTrustedClientIp,
  getNextIndiaMidnightIso,
  GlobalUpstreamCapacityError,
  hashUsageValue,
  isProviderFailureForRefund,
  refundUsageOnce,
  reserveUpstreamCallOrThrow,
  reserveUsageSlot,
  resolveUsageIdentity,
  shouldEnforceIpAndGlobalLimits,
  signGuestId,
  verifySignedGuestCookie,
} from "@/lib/usage";

function makeRequest(
  url: string,
  method: "GET" | "POST",
  body?: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("usage config, India reset time, signed cookies, and strict limits", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      USAGE_HASH_SECRET: "test-usage-hash-secret-32-chars-ok",
    };
    mockRpc.mockReset();
    mockAdminFrom.mockReset();
    mockGetUser.mockReset();
    mockRunPromptSampleTest.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("holds expected free-tier limits and safe headroom ratios in lib/limits.ts", () => {
    expect(USAGE_LIMITS.guest).toEqual({ generatePerDay: 5, testPerDay: 3 });
    expect(USAGE_LIMITS.signedIn).toEqual({
      generatePerDay: 10,
      testPerDay: 5,
    });
    expect(USAGE_LIMITS.guestIpPerDay).toEqual({
      generatePerDay: 15,
      testPerDay: 8,
    });
    expect(USAGE_LIMITS.unknownIpPerDay).toEqual({
      generatePerDay: 40,
      testPerDay: 20,
      eventPerDay: 500,
      feedbackPerDay: 100,
    });
    expect(USAGE_LIMITS.globalPerDay).toEqual({
      generatePerDay: 140,
      testPerDay: 50,
    });
    expect(USAGE_LIMITS.refundsPerIdentityPerDay).toBe(10);
    expect(USAGE_LIMITS.globalUpstreamCallsPerDay).toBe(240);
    expect(USAGE_LIMITS.eventsPerIdentityPerDay).toBe(200);

    // Stay <= half of Google's daily free-tier RPD (IST vs Google reset offset),
    // and keep planned reservations <= 90% of upstream call budget to leave room for retries.
    expect(USAGE_LIMITS.globalUpstreamCallsPerDay * 2).toBeLessThanOrEqual(
      GEMINI_FREE_TIER_RPD
    );
    expect(
      USAGE_LIMITS.globalPerDay.generatePerDay + USAGE_LIMITS.globalPerDay.testPerDay
    ).toBeLessThanOrEqual(USAGE_LIMITS.globalUpstreamCallsPerDay * 0.9);

    // Every per-identity, per-IP, and unknown-IP cap must stay at or below the matching global cap.
    expect(USAGE_LIMITS.guest.generatePerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.generatePerDay
    );
    expect(USAGE_LIMITS.signedIn.generatePerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.generatePerDay
    );
    expect(USAGE_LIMITS.guestIpPerDay.generatePerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.generatePerDay
    );
    expect(USAGE_LIMITS.unknownIpPerDay.generatePerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.generatePerDay
    );

    expect(USAGE_LIMITS.guest.testPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.testPerDay
    );
    expect(USAGE_LIMITS.signedIn.testPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.testPerDay
    );
    expect(USAGE_LIMITS.guestIpPerDay.testPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.testPerDay
    );
    expect(USAGE_LIMITS.unknownIpPerDay.testPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalPerDay.testPerDay
    );

    expect(USAGE_LIMITS.feedbackPerSessionPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalFeedbackPerDay
    );
    expect(USAGE_LIMITS.feedbackIpPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalFeedbackPerDay
    );
    expect(USAGE_LIMITS.unknownIpPerDay.feedbackPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalFeedbackPerDay
    );

    expect(USAGE_LIMITS.eventsPerIdentityPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalEventsPerDay
    );
    expect(USAGE_LIMITS.eventsIpPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalEventsPerDay
    );
    expect(USAGE_LIMITS.unknownIpPerDay.eventPerDay).toBeLessThanOrEqual(
      USAGE_LIMITS.globalEventsPerDay
    );
  });

  it("computes the next midnight in Asia/Kolkata accurately", () => {
    // 2026-12-18 18:29:00Z is 2026-12-18 23:59:00 IST -> next midnight is 18:30:00Z
    expect(getNextIndiaMidnightIso(new Date("2026-12-18T18:29:00.000Z"))).toBe(
      "2026-12-18T18:30:00.000Z"
    );
    // 2026-12-18 18:31:00Z is 2026-12-19 00:01:00 IST -> next midnight is Dec 19 18:30:00Z
    expect(getNextIndiaMidnightIso(new Date("2026-12-18T18:31:00.000Z"))).toBe(
      "2026-12-19T18:30:00.000Z"
    );
  });

  it("signs and verifies guest cookies with timing-safe verification", () => {
    const secret = "test-secret";
    const id = "0123456789abcdef0123456789abcdef";
    const signed = signGuestId(id, secret);

    expect(verifySignedGuestCookie(signed, secret)).toBe(id);
    expect(verifySignedGuestCookie(`${id}.${"0".repeat(64)}`, secret)).toBeNull();
    expect(verifySignedGuestCookie("tampered", secret)).toBeNull();
    expect(verifySignedGuestCookie(undefined, secret)).toBeNull();
  });

  it("skips IP and global caps locally unless LIMITS_STRICT=true and enforces them in production", () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.LIMITS_STRICT;
    expect(shouldEnforceIpAndGlobalLimits()).toBe(false);

    const devGuestScopes = buildScopeEntries(
      {
        isSignedIn: false,
        userKey: "g:abc",
        ipKey: "ip:xyz",
        newGuestCookieValue: null,
      },
      "generate"
    );
    expect(devGuestScopes.map((s) => s.scope)).toEqual(["user"]);

    process.env.LIMITS_STRICT = "true";
    expect(shouldEnforceIpAndGlobalLimits()).toBe(true);
    const strictGuestScopes = buildScopeEntries(
      {
        isSignedIn: false,
        userKey: "g:abc",
        ipKey: "ip:xyz",
        newGuestCookieValue: null,
      },
      "generate"
    );
    expect(strictGuestScopes.map((s) => s.scope)).toEqual([
      "user",
      "ip",
      "global",
    ]);

    const strictSignedInScopes = buildScopeEntries(
      {
        isSignedIn: true,
        userKey: "u:123",
        ipKey: null,
        newGuestCookieValue: null,
      },
      "test"
    );
    expect(strictSignedInScopes.map((s) => [s.scope, s.limit])).toEqual([
      ["user", 5],
      ["global", 50],
    ]);

    delete process.env.LIMITS_STRICT;
    vi.stubEnv("NODE_ENV", "production");
    expect(shouldEnforceIpAndGlobalLimits()).toBe(true);
    vi.unstubAllEnvs();
  });

  it("trusts only Vercel IP headers on Vercel and ignores spoofed x-forwarded-for", async () => {
    process.env.VERCEL = "1";
    const req = makeRequest("http://localhost:3000/api/usage", "GET", undefined, {
      "x-forwarded-for": "9.9.9.9",
      "x-vercel-forwarded-for": "203.0.113.5, 10.0.0.1",
    });
    expect(extractTrustedClientIp(req)).toBe("203.0.113.5");

    const reqWithoutPlatformIp = makeRequest(
      "http://localhost:3000/api/usage",
      "GET",
      undefined,
      { "x-forwarded-for": "9.9.9.9" }
    );
    expect(extractTrustedClientIp(reqWithoutPlatformIp)).toBeNull();

    // Off Vercel in production: ignore client headers unless TRUSTED_CLIENT_IP_HEADER is set,
    // and fall back to shared "unknown" IP bucket instead of "127.0.0.1" or skipping IP cap.
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    delete process.env.TRUSTED_CLIENT_IP_HEADER;
    vi.stubEnv("NODE_ENV", "production");

    const offVercelReq = makeRequest(
      "http://localhost:3000/api/usage",
      "GET",
      undefined,
      {
        "x-real-ip": "198.51.100.7",
        "x-vercel-forwarded-for": "198.51.100.8",
        "x-forwarded-for": "198.51.100.9",
      }
    );
    expect(extractTrustedClientIp(offVercelReq)).toBeNull();

    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unknownIpIdentity = await resolveUsageIdentity(offVercelReq);
    expect(unknownIpIdentity.isUnknownIp).toBe(true);
    expect(unknownIpIdentity.ipKey).toBe(
      hashUsageValue("ip", "unknown", "test-usage-hash-secret-32-chars-ok")
    );
    const unknownScopes = buildScopeEntries(unknownIpIdentity, "generate");
    expect(unknownScopes.find((s) => s.scope === "ip")?.limit).toBe(
      USAGE_LIMITS.unknownIpPerDay.generatePerDay
    );

    process.env.TRUSTED_CLIENT_IP_HEADER = "cf-connecting-ip";
    const configuredProxyReq = makeRequest(
      "http://localhost:3000/api/usage",
      "GET",
      undefined,
      { "cf-connecting-ip": "203.0.113.99" }
    );
    expect(extractTrustedClientIp(configuredProxyReq)).toBe("203.0.113.99");
    vi.unstubAllEnvs();
  });

  it("counts signed-in users by user id and guests by signed cookie without storing raw ids", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-uuid-123" } },
    });
    const signedInIdentity = await resolveUsageIdentity(
      makeRequest("http://localhost:3000/api/usage", "GET")
    );
    expect(signedInIdentity.isSignedIn).toBe(true);
    expect(signedInIdentity.userKey).toMatch(/^u:[a-f0-9]{64}$/);
    expect(signedInIdentity.userKey).not.toContain("user-uuid-123");
    expect(signedInIdentity.newGuestCookieValue).toBeNull();

    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const guestIdentity = await resolveUsageIdentity(
      makeRequest("http://localhost:3000/api/usage", "GET")
    );
    expect(guestIdentity.isSignedIn).toBe(false);
    expect(guestIdentity.userKey).toMatch(/^g:[a-f0-9]{64}$/);
    expect(guestIdentity.newGuestCookieValue).toMatch(
      /^[a-f0-9]{32}\.[a-f0-9]{64}$/
    );
  });

  it("refunds at most once per reservation", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    const reservation = {
      keys: ["g:abc"],
      identityKey: "g:abc",
      kind: "generate" as const,
      refunded: false,
    };

    await refundUsageOnce(reservation);
    await refundUsageOnce(reservation);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("refund_usage", {
      p_keys: ["g:abc"],
      p_kind: "generate",
      p_identity_key: "g:abc",
      p_refund_limit: USAGE_LIMITS.refundsPerIdentityPerDay,
    });
  });

  it("refunds only provider failures and enforces un-refunded upstream capacity checks", async () => {
    expect(
      isProviderFailureForRefund(
        new PromptGenerationError("AI_ERROR", "Busy", {
          attempt: 1,
          maxAttempts: 3,
          status: 503,
        })
      )
    ).toBe(true);
    expect(
      isProviderFailureForRefund(
        new PromptGenerationError("TIMEOUT_ERROR", "Timed out", {
          attempt: 1,
          maxAttempts: 2,
        })
      )
    ).toBe(true);
    expect(
      isProviderFailureForRefund(
        new PromptGenerationError("OUTPUT_INVALID_ERROR", "Bad JSON", {
          attempt: 2,
          maxAttempts: 2,
        })
      )
    ).toBe(false);
    expect(
      isProviderFailureForRefund(new GlobalUpstreamCapacityError())
    ).toBe(false);

    mockRpc.mockResolvedValueOnce({ data: [{ allowed: true }], error: null });
    await expect(reserveUpstreamCallOrThrow()).resolves.toBeUndefined();

    mockRpc.mockResolvedValueOnce({ data: [{ allowed: false }], error: null });
    await expect(reserveUpstreamCallOrThrow()).rejects.toBeInstanceOf(
      GlobalUpstreamCapacityError
    );

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "db error" },
    });
    await expect(reserveUpstreamCallOrThrow()).rejects.toBeInstanceOf(
      GlobalUpstreamCapacityError
    );
  });

  it("returns blockedScope from reserve_usage when atomic check rejects", async () => {
    process.env.LIMITS_STRICT = "true";
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: false, blocked_scope: "ip", remaining: 0 }],
      error: null,
    });

    const result = await reserveUsageSlot(
      {
        isSignedIn: false,
        userKey: "g:abc",
        ipKey: "ip:xyz",
        newGuestCookieValue: null,
      },
      "generate"
    );

    expect(result).toEqual({
      allowed: false,
      blockedScope: "ip",
      remaining: 0,
      limit: 5,
    });
  });
});

describe("/api/usage, /api/test, and /api/feedback routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      USAGE_HASH_SECRET: "test-usage-hash-secret-32-chars-ok",
    };
    mockRpc.mockReset();
    mockAdminFrom.mockReset();
    mockGetUser.mockReset();
    mockRunPromptSampleTest.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("GET /api/usage returns remaining limits and sets a signed httpOnly guest cookie", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockRpc.mockResolvedValue({
      data: [{ usage_key: "any", generate_count: 0, test_count: 0 }],
      error: null,
    });

    const resp = await usageGET(
      makeRequest("http://localhost:3000/api/usage", "GET")
    );
    expect(resp.status).toBe(200);
    expect(resp.headers.get("cache-control")).toBe("no-store");

    const data = await resp.json();
    expect(data.generate).toEqual({ remaining: 5, limit: 5 });
    expect(data.test).toEqual({ remaining: 3, limit: 3 });

    const setCookie = resp.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("pc_gid=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    // When global capacity has fewer units left than the user's personal cap,
    // GET /api/usage clamps remaining to the smaller global remainder.
    vi.stubEnv("NODE_ENV", "production");
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-123" } } });
    mockRpc.mockResolvedValueOnce({
      data: [{ usage_key: "global:all", generate_count: 138, test_count: 49 }],
      error: null,
    });
    const clampedResp = await usageGET(
      makeRequest("http://localhost:3000/api/usage", "GET")
    );
    const clampedJson = await clampedResp.json();
    expect(clampedJson.generate).toEqual({ remaining: 2, limit: 10 });
    expect(clampedJson.test).toEqual({ remaining: 1, limit: 5 });
    vi.unstubAllEnvs();
  });

  it("POST /api/test validates input, labels sample output, and refunds once on AI error", async () => {
    const shortResp = await testPOST(
      makeRequest("http://localhost:3000/api/test", "POST", {
        promptText: "hi",
      })
    );
    expect(shortResp.status).toBe(400);

    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: true, blocked_scope: null, remaining: 2 }],
      error: null,
    });
    mockRunPromptSampleTest.mockResolvedValueOnce({
      sampleOutput: "Sample answer text",
      label: "Sample - check facts",
    });

    const okResp = await testPOST(
      makeRequest("http://localhost:3000/api/test", "POST", {
        promptText: "Write a short thank-you note to my mentor.",
      })
    );
    expect(okResp.status).toBe(200);
    const okJson = await okResp.json();
    expect(okJson.label).toBe("Sample - check facts");
    expect(okJson.sampleOutput).toBe("Sample answer text");
    expect(okJson.usage.remaining).toBe(2);

    mockRpc
      .mockResolvedValueOnce({
        data: [{ allowed: true, blocked_scope: null, remaining: 1 }],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });
    mockRunPromptSampleTest.mockRejectedValueOnce(
      new PromptGenerationError("AI_ERROR", "Overloaded", {
        attempt: 2,
        maxAttempts: 2,
        status: 503,
      })
    );

    const errResp = await testPOST(
      makeRequest("http://localhost:3000/api/test", "POST", {
        promptText: "Write a short thank-you note to my mentor.",
      })
    );
    expect(errResp.status).toBe(503);
    expect(mockRpc).toHaveBeenCalledWith(
      "refund_usage",
      expect.objectContaining({ p_kind: "test" })
    );
  });

  it("POST /api/feedback validates no text, supports updating recent rating, and enforces session cap", async () => {
    const withTextResp = await feedbackPOST(
      makeRequest("http://localhost:3000/api/feedback", "POST", {
        domain: "write-draft",
        variant: "quick",
        rating: "up",
        comment: "no text allowed",
      })
    );
    expect(withTextResp.status).toBe(400);

    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: true, blocked_scope: null, remaining: 19 }],
      error: null,
    });
    const insertSingle = vi.fn().mockResolvedValue({
      data: { id: "11111111-1111-4111-8111-111111111111", rating: "up" },
      error: null,
    });
    mockAdminFrom.mockReturnValueOnce({
      insert: () => ({
        select: () => ({
          single: insertSingle,
        }),
      }),
    });

    const createResp = await feedbackPOST(
      makeRequest("http://localhost:3000/api/feedback", "POST", {
        domain: "write-draft",
        variant: "quick",
        rating: "up",
      })
    );
    expect(createResp.status).toBe(201);
    const createJson = await createResp.json();
    expect(createJson).toEqual({
      feedbackId: "11111111-1111-4111-8111-111111111111",
      rating: "up",
    });

    // Update rating within 24 hours
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: true, blocked_scope: null, remaining: 18 }],
      error: null,
    });
    const updateSpy = vi.fn().mockReturnValue({
      eq: () => ({
        eq: () => ({
          eq: () => ({
            gte: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "11111111-1111-4111-8111-111111111111",
                    rating: "down",
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    });
    mockAdminFrom.mockReturnValueOnce({ update: updateSpy });

    const updateResp = await feedbackPOST(
      makeRequest("http://localhost:3000/api/feedback", "POST", {
        domain: "write-draft",
        variant: "quick",
        rating: "down",
        feedbackId: "11111111-1111-4111-8111-111111111111",
      })
    );
    expect(updateResp.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith({ rating: "down" });

    // Session feedback cap hit
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: false, blocked_scope: "user", remaining: 0 }],
      error: null,
    });
    const capResp = await feedbackPOST(
      makeRequest("http://localhost:3000/api/feedback", "POST", {
        domain: "write-draft",
        variant: "quick",
        rating: "up",
      })
    );
    expect(capResp.status).toBe(429);
  });
});
