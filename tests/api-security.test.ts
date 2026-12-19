import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountDeletionError } from "@/lib/db/delete-account";

const CANARY_GEMINI_KEY = "AIzaCanarySecretGeminiKey998877";
const CANARY_SUPA_SECRET = "sb_secret_CanarySupabaseKey445566";
const CANARY_USER_TEXT = "CANARY_PRIVATE_IDEA_DO_NOT_LOG_12345";
const CANARY_EMAIL = "canary.private@example.org";

const mockGetUser = vi.fn();
const mockTemplatesFrom = vi.fn();
const mockAdminFrom = vi.fn();
const mockGeneratePrompts = vi.fn();
const mockRunPromptSampleTest = vi.fn();
const mockDeleteAccountData = vi.fn();
const mockResolveUsageIdentity = vi.fn();
const mockReserveUsageSlot = vi.fn();
const mockRefundUsageOnce = vi.fn();
const mockReserveFeedbackSessionSlot = vi.fn();
const mockReserveEventSlot = vi.fn();
const mockGetUsageSummary = vi.fn();

vi.mock("@/lib/db/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockTemplatesFrom,
  }),
}));

vi.mock("@/lib/db/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mockAdminFrom,
  }),
}));

vi.mock("@/lib/db/delete-account", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/delete-account")>(
    "@/lib/db/delete-account"
  );
  return {
    ...actual,
    deleteAccountData: (
      ...args: Parameters<typeof actual.deleteAccountData>
    ) => mockDeleteAccountData(...args),
  };
});

vi.mock("@/lib/ai/generate", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/generate")>(
    "@/lib/ai/generate"
  );
  return {
    ...actual,
    generatePrompts: (...args: Parameters<typeof actual.generatePrompts>) =>
      mockGeneratePrompts(...args),
  };
});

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

vi.mock("@/lib/usage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/usage")>(
    "@/lib/usage"
  );
  return {
    ...actual,
    resolveUsageIdentity: (
      ...args: Parameters<typeof actual.resolveUsageIdentity>
    ) => mockResolveUsageIdentity(...args),
    reserveUsageSlot: (...args: Parameters<typeof actual.reserveUsageSlot>) =>
      mockReserveUsageSlot(...args),
    refundUsageOnce: (...args: Parameters<typeof actual.refundUsageOnce>) =>
      mockRefundUsageOnce(...args),
    reserveFeedbackSessionSlot: (
      ...args: Parameters<typeof actual.reserveFeedbackSessionSlot>
    ) => mockReserveFeedbackSessionSlot(...args),
    reserveEventSlot: (
      ...args: Parameters<typeof actual.reserveEventSlot>
    ) => mockReserveEventSlot(...args),
    getUsageSummary: (...args: Parameters<typeof actual.getUsageSummary>) =>
      mockGetUsageSummary(...args),
  };
});

import { DELETE as deleteAccount } from "@/app/api/account/route";
import { POST as postEvent } from "@/app/api/events/route";
import { POST as postFeedback } from "@/app/api/feedback/route";
import { POST as postGenerate } from "@/app/api/generate/route";
import {
  GET as getTemplates,
  POST as postTemplate,
} from "@/app/api/templates/route";
import {
  DELETE as deleteTemplateById,
  GET as getTemplateById,
  PATCH as patchTemplateById,
} from "@/app/api/templates/[id]/route";
import { POST as postTest } from "@/app/api/test/route";
import { GET as getUsage } from "@/app/api/usage/route";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

function makeReq(
  url: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined
      ? { body: typeof body === "string" ? body : JSON.stringify(body) }
      : {}),
  });
}

describe("API security & contract coverage across all routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = CANARY_GEMINI_KEY;
    process.env.SUPABASE_SECRET_KEY = CANARY_SUPA_SECRET;

    mockGetUser.mockResolvedValue({
      data: { user: { id: VALID_UUID, email: CANARY_EMAIL } },
      error: null,
    });
    mockResolveUsageIdentity.mockResolvedValue({
      isSignedIn: true,
      userKey: "u:test",
      ipKey: null,
      newGuestCookieValue: null,
    });
    mockReserveUsageSlot.mockResolvedValue({
      allowed: true,
      remaining: 19,
      limit: 20,
      reservation: { keys: ["u:test"], kind: "generate", refunded: false },
    });
    mockReserveFeedbackSessionSlot.mockResolvedValue(true);
    mockReserveEventSlot.mockResolvedValue(true);
    mockRefundUsageOnce.mockResolvedValue(undefined);
    mockGetUsageSummary.mockResolvedValue({
      isSignedIn: true,
      generate: { remaining: 20, limit: 20 },
      test: { remaining: 10, limit: 10 },
      resetAt: "2026-12-18T18:30:00.000Z",
      resetLabel: "12:00 AM IST (India time)",
    });

    mockAdminFrom.mockImplementation(() => ({
      insert: () => ({
        error: null,
        select: () => ({
          single: async () => ({
            data: { id: VALID_UUID, rating: "up" },
            error: null,
          }),
        }),
      }),
    }));

    mockTemplatesFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [], error: null }),
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces same-origin / rejects cross-site requests with 403 and no-store on all mutating routes", async () => {
    const cases: Array<{
      name: string;
      run: (headers: Record<string, string>) => Promise<Response>;
    }> = [
      {
        name: "POST /api/generate",
        run: (h) => postGenerate(makeReq("http://localhost:3000/api/generate", "POST", {}, h)),
      },
      {
        name: "POST /api/test",
        run: (h) => postTest(makeReq("http://localhost:3000/api/test", "POST", {}, h)),
      },
      {
        name: "POST /api/feedback",
        run: (h) => postFeedback(makeReq("http://localhost:3000/api/feedback", "POST", {}, h)),
      },
      {
        name: "POST /api/events",
        run: (h) => postEvent(makeReq("http://localhost:3000/api/events", "POST", {}, h)),
      },
      {
        name: "POST /api/templates",
        run: (h) => postTemplate(makeReq("http://localhost:3000/api/templates", "POST", {}, h)),
      },
      {
        name: "PATCH /api/templates/[id]",
        run: (h) =>
          patchTemplateById(
            makeReq(`http://localhost:3000/api/templates/${VALID_UUID}`, "PATCH", {}, h),
            { params: Promise.resolve({ id: VALID_UUID }) }
          ),
      },
      {
        name: "DELETE /api/templates/[id]",
        run: (h) =>
          deleteTemplateById(
            makeReq(`http://localhost:3000/api/templates/${VALID_UUID}`, "DELETE", undefined, h),
            { params: Promise.resolve({ id: VALID_UUID }) }
          ),
      },
      {
        name: "DELETE /api/account",
        run: (h) =>
          deleteAccount(makeReq("http://localhost:3000/api/account", "DELETE", {}, h)),
      },
    ];

    for (const c of cases) {
      const evilOriginRes = await c.run({ origin: "https://evil.example" });
      expect(evilOriginRes.status, `${c.name} evil origin`).toBe(403);
      expect(evilOriginRes.headers.get("cache-control")).toBe("no-store");

      const crossSiteRes = await c.run({ "sec-fetch-site": "cross-site" });
      expect(crossSiteRes.status, `${c.name} sec-fetch-site`).toBe(403);
      expect(crossSiteRes.headers.get("cache-control")).toBe("no-store");

      // Fail closed when Origin, Referer, and Sec-Fetch-Site are all missing.
      const reqNoOriginHeaders = new NextRequest(
        c.name.includes("[id]")
          ? `http://localhost:3000/api/templates/${VALID_UUID}`
          : `http://localhost:3000${c.name.split(" ")[1]}`,
        {
          method: c.name.split(" ")[0],
          headers: { host: "localhost:3000" },
        }
      );
      const missingRes = c.name.includes("[id]")
        ? c.name.startsWith("PATCH")
          ? await patchTemplateById(reqNoOriginHeaders, {
              params: Promise.resolve({ id: VALID_UUID }),
            })
          : await deleteTemplateById(reqNoOriginHeaders, {
              params: Promise.resolve({ id: VALID_UUID }),
            })
        : await (c.name === "POST /api/generate"
            ? postGenerate(reqNoOriginHeaders)
            : c.name === "POST /api/test"
              ? postTest(reqNoOriginHeaders)
              : c.name === "POST /api/feedback"
                ? postFeedback(reqNoOriginHeaders)
                : c.name === "POST /api/events"
                  ? postEvent(reqNoOriginHeaders)
                  : c.name === "POST /api/templates"
                    ? postTemplate(reqNoOriginHeaders)
                    : deleteAccount(reqNoOriginHeaders));
      expect(missingRes.status, `${c.name} missing origin headers`).toBe(403);
      expect(missingRes.headers.get("cache-control")).toBe("no-store");

      // Stop trusting x-forwarded-host against spoofed Origin.
      const spoofedFwdHostRes = await c.run({
        origin: "https://evil.example",
        "x-forwarded-host": "evil.example",
      });
      expect(spoofedFwdHostRes.status, `${c.name} spoofed x-forwarded-host`).toBe(
        403
      );
    }

    // Sec-Fetch-Site: same-origin and matching Referer are accepted cleanly when Origin is omitted.
    const sameOriginReq = new NextRequest("http://localhost:3000/api/events", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "copy",
        domain: "write-draft",
        variant: "quick",
        anonymousSessionId: "session-same-origin-1",
      }),
    });
    const sameOriginRes = await postEvent(sameOriginReq);
    expect(sameOriginRes.status).toBe(201);

    // /api/events and /api/feedback enforce caps (429) and fail closed (503).
    mockReserveEventSlot.mockResolvedValueOnce(false);
    const evtCapRes = await postEvent(
      makeReq("http://localhost:3000/api/events", "POST", {
        name: "copy",
        anonymousSessionId: "session-cap-test-1",
      })
    );
    expect(evtCapRes.status).toBe(429);

    mockReserveEventSlot.mockRejectedValueOnce(new Error("DB down"));
    const evtErrRes = await postEvent(
      makeReq("http://localhost:3000/api/events", "POST", {
        name: "copy",
        anonymousSessionId: "session-err-test-1",
      })
    );
    expect(evtErrRes.status).toBe(503);

    mockReserveFeedbackSessionSlot.mockRejectedValueOnce(new Error("DB down"));
    const fbErrRes = await postFeedback(
      makeReq("http://localhost:3000/api/feedback", "POST", {
        domain: "write-draft",
        variant: "quick",
        rating: "up",
      })
    );
    expect(fbErrRes.status).toBe(503);
  });

  it("enforces body size limits with 413 and no-store across all body routes", async () => {
    const oversized25k = JSON.stringify({ payload: "x".repeat(25 * 1024) });
    const oversized2k = JSON.stringify({ payload: "x".repeat(2200) });

    const cases: Array<{ name: string; run: () => Promise<Response> }> = [
      {
        name: "POST /api/generate",
        run: () =>
          postGenerate(
            makeReq("http://localhost:3000/api/generate", "POST", oversized25k)
          ),
      },
      {
        name: "POST /api/test",
        run: () =>
          postTest(makeReq("http://localhost:3000/api/test", "POST", oversized25k)),
      },
      {
        name: "POST /api/feedback",
        run: () =>
          postFeedback(
            makeReq("http://localhost:3000/api/feedback", "POST", oversized2k)
          ),
      },
      {
        name: "POST /api/events",
        run: () =>
          postEvent(makeReq("http://localhost:3000/api/events", "POST", oversized2k)),
      },
      {
        name: "POST /api/templates",
        run: () =>
          postTemplate(
            makeReq("http://localhost:3000/api/templates", "POST", oversized25k)
          ),
      },
      {
        name: "PATCH /api/templates/[id]",
        run: () =>
          patchTemplateById(
            makeReq(
              `http://localhost:3000/api/templates/${VALID_UUID}`,
              "PATCH",
              oversized25k
            ),
            { params: Promise.resolve({ id: VALID_UUID }) }
          ),
      },
      {
        name: "DELETE /api/account",
        run: () =>
          deleteAccount(
            makeReq("http://localhost:3000/api/account", "DELETE", oversized2k)
          ),
      },
    ];

    for (const c of cases) {
      const res = await c.run();
      expect(res.status, `${c.name} size limit`).toBe(413);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("returns validation errors with Cache-Control: no-store across every route", async () => {
    const rGen = await postGenerate(
      makeReq("http://localhost:3000/api/generate", "POST", { domain: "bad" })
    );
    expect(rGen.status).toBe(400);
    expect(rGen.headers.get("cache-control")).toBe("no-store");

    const rTest = await postTest(
      makeReq("http://localhost:3000/api/test", "POST", { promptText: "hi" })
    );
    expect(rTest.status).toBe(400);
    expect(rTest.headers.get("cache-control")).toBe("no-store");

    const rFb = await postFeedback(
      makeReq("http://localhost:3000/api/feedback", "POST", { rating: "nope" })
    );
    expect(rFb.status).toBe(400);
    expect(rFb.headers.get("cache-control")).toBe("no-store");

    const rEvt = await postEvent(
      makeReq("http://localhost:3000/api/events", "POST", { name: "invalid" })
    );
    expect(rEvt.status).toBe(400);
    expect(rEvt.headers.get("cache-control")).toBe("no-store");

    const rTplCreate = await postTemplate(
      makeReq("http://localhost:3000/api/templates", "POST", { title: "" })
    );
    expect(rTplCreate.status).toBe(400);
    expect(rTplCreate.headers.get("cache-control")).toBe("no-store");

    const rTplBadIdGet = await getTemplateById(
      makeReq("http://localhost:3000/api/templates/not-a-uuid", "GET"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(rTplBadIdGet.status).toBe(404);
    expect(rTplBadIdGet.headers.get("cache-control")).toBe("no-store");

    const rTplBadIdPatch = await patchTemplateById(
      makeReq("http://localhost:3000/api/templates/not-a-uuid", "PATCH", {}),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(rTplBadIdPatch.status).toBe(404);
    expect(rTplBadIdPatch.headers.get("cache-control")).toBe("no-store");

    const rTplBadIdDelete = await deleteTemplateById(
      makeReq("http://localhost:3000/api/templates/not-a-uuid", "DELETE"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(rTplBadIdDelete.status).toBe(404);
    expect(rTplBadIdDelete.headers.get("cache-control")).toBe("no-store");

    const rAccBad = await deleteAccount(
      makeReq("http://localhost:3000/api/account", "DELETE", {
        confirmation: "no",
      })
    );
    expect(rAccBad.status).toBe(400);
    expect(rAccBad.headers.get("cache-control")).toBe("no-store");

    const rUsage = await getUsage(
      makeReq("http://localhost:3000/api/usage", "GET")
    );
    expect(rUsage.status).toBe(200);
    expect(rUsage.headers.get("cache-control")).toBe("no-store");

    const rTplList = await getTemplates();
    expect(rTplList.status).toBe(200);
    expect(rTplList.headers.get("cache-control")).toBe("no-store");
  });

  it("never leaks API keys, secret keys, emails, or user text in responses or logs", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mockGeneratePrompts.mockRejectedValue(
      new Error(
        `SDK boom with ${CANARY_GEMINI_KEY} and ${CANARY_USER_TEXT}`
      )
    );
    mockRunPromptSampleTest.mockRejectedValue(
      new Error(
        `Test boom with ${CANARY_GEMINI_KEY} and ${CANARY_USER_TEXT}`
      )
    );
    mockDeleteAccountData.mockRejectedValue(
      new AccountDeletionError("events", "Delete failed")
    );

    const resGen = await postGenerate(
      makeReq("http://localhost:3000/api/generate", "POST", {
        domain: "write-draft",
        userType: "student",
        idea: CANARY_USER_TEXT,
        answers: { reader: CANARY_USER_TEXT },
      })
    );
    const bodyGen = await resGen.text();

    const resTest = await postTest(
      makeReq("http://localhost:3000/api/test", "POST", {
        promptText: CANARY_USER_TEXT,
      })
    );
    const bodyTest = await resTest.text();

    const resEvt = await postEvent(
      makeReq("http://localhost:3000/api/events", "POST", {
        name: "copy",
        domain: "write-draft",
        variant: "quick",
        anonymousSessionId: "session-canary-check",
      })
    );
    const bodyEvt = await resEvt.text();

    const resAcc = await deleteAccount(
      makeReq("http://localhost:3000/api/account", "DELETE", {
        confirmation: "DELETE",
      })
    );
    const bodyAcc = await resAcc.text();

    const combinedOutputs = [
      bodyGen,
      bodyTest,
      bodyEvt,
      bodyAcc,
      ...logSpy.mock.calls.flat(),
      ...infoSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ].join("\n");

    expect(combinedOutputs).not.toContain(CANARY_GEMINI_KEY);
    expect(combinedOutputs).not.toContain(CANARY_SUPA_SECRET);
    expect(combinedOutputs).not.toContain(CANARY_USER_TEXT);
    expect(combinedOutputs).not.toContain(CANARY_EMAIL);
  });
});
