import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PromptGenerationError } from "@/lib/ai/generate";

const mockGeneratePrompts = vi.fn();
const mockResolveUsageIdentity = vi.fn();
const mockReserveUsageSlot = vi.fn();
const mockRefundUsageOnce = vi.fn();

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
  };
});

import { POST } from "@/app/api/generate/route";

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  const rawBody = typeof body === "string" ? body : JSON.stringify(body);
  return new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...headers,
    },
    body: rawBody,
  });
}

describe("POST /api/generate", () => {
  beforeEach(() => {
    mockGeneratePrompts.mockReset();
    mockResolveUsageIdentity.mockReset();
    mockReserveUsageSlot.mockReset();
    mockRefundUsageOnce.mockReset();

    mockResolveUsageIdentity.mockResolvedValue({
      isSignedIn: false,
      userKey: "g:hashed_guest",
      ipKey: "ip:hashed_ip",
      newGuestCookieValue: null,
    });
    mockReserveUsageSlot.mockResolvedValue({
      allowed: true,
      reservation: {
        keys: ["g:hashed_guest"],
        kind: "generate",
        refunded: false,
      },
      remaining: 4,
      limit: 5,
    });
  });

  it("validates input, trims answers, returns modelUsed with no-store, and logs without user text", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const secretIdea = "Draft a message about my unique scholarship project";

    mockGeneratePrompts.mockResolvedValue({
      quick: { title: "Quick", promptText: "Quick text [tone]", variables: [] },
      detailed: {
        title: "Detailed",
        promptText: "Detailed text [tone]",
        variables: [],
      },
      askFirst: {
        title: "Ask First",
        promptText: "Ask text [topic]",
        variables: [],
      },
      modelUsed: "gemini-2.5-flash",
    });

    try {
      const response = await POST(
        makeRequest({
          domain: "write-draft",
          userType: "student",
          idea: `  ${secretIdea}  `,
          answers: {
            reader: "  Scholarship committee  ",
            tone: "   ",
          },
        })
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");

      const data = await response.json();
      expect(data.modelUsed).toBe("gemini-2.5-flash");
      expect(data.quick.title).toBe("Quick");
      expect(data.usage.remaining).toBe(4);
      expect(mockRefundUsageOnce).not.toHaveBeenCalled();

      expect(mockGeneratePrompts).toHaveBeenCalledWith(
        expect.objectContaining({
          userType: "student",
          idea: secretIdea,
          answers: { reader: "Scholarship committee" },
        }),
        expect.objectContaining({
          beforeModelAttempt: expect.any(Function),
        })
      );

      const loggedLines = infoSpy.mock.calls.map((call) => call.join(" "));
      expect(loggedLines.some((line) => line.includes("status=200"))).toBe(true);
      expect(loggedLines.some((line) => line.includes(secretIdea))).toBe(false);
    } finally {
      infoSpy.mockRestore();
    }
  });

  it("rejects requests from other origins with 403 and no-store", async () => {
    const response = await POST(
      makeRequest(
        {
          domain: "write-draft",
          userType: "student",
          idea: "Help me write an email",
        },
        { origin: "https://other.example" }
      )
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const data = await response.json();
    expect(typeof data.requestId).toBe("string");
  });

  it("rejects oversized request bodies", async () => {
    const hugeBody = JSON.stringify({
      domain: "write-draft",
      userType: "student",
      idea: "a".repeat(20_000),
    });

    const response = await POST(makeRequest(hugeBody));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 400 for short idea, invalid domain, or unknown answer key", async () => {
    const shortResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "student",
        idea: "hi",
      })
    );
    expect(shortResp.status).toBe(400);
    expect(shortResp.headers.get("cache-control")).toBe("no-store");

    const badAnswerResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "student",
        idea: "Write an internship email",
        answers: { notAValidQuestionKey: "value" },
      })
    );
    expect(badAnswerResp.status).toBe(400);
    const badAnswerJson = await badAnswerResp.json();
    expect(typeof badAnswerJson.requestId).toBe("string");
  });

  it("returns friendly 429/503 and 500 messages and refunds reservation once on failure", async () => {
    mockGeneratePrompts.mockRejectedValueOnce(
      new PromptGenerationError("AI_ERROR", "Rate limit", {
        attempt: 3,
        maxAttempts: 3,
        status: 429,
        errorCode: "RATE_LIMIT",
      })
    );

    const busyResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "professional",
        idea: "Write a client status update",
      })
    );
    expect(busyResp.status).toBe(429);
    expect(busyResp.headers.get("cache-control")).toBe("no-store");
    const busyJson = await busyResp.json();
    expect(busyJson.error).toBe("AI is busy, please try again in a moment.");
    expect(typeof busyJson.requestId).toBe("string");
    expect(mockRefundUsageOnce).toHaveBeenCalledTimes(1);

    mockRefundUsageOnce.mockClear();
    mockGeneratePrompts.mockRejectedValueOnce(
      new Error("SENSITIVE_SDK_DETAIL_SHOULD_NOT_LEAK")
    );

    const errResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "professional",
        idea: "Write a client status update",
      })
    );
    expect(errResp.status).toBe(500);
    expect(errResp.headers.get("cache-control")).toBe("no-store");
    const errJson = await errResp.json();
    expect(errJson.error).toBe(
      "Could not create prompts right now. Please try again."
    );
    expect(JSON.stringify(errJson)).not.toContain(
      "SENSITIVE_SDK_DETAIL_SHOULD_NOT_LEAK"
    );
    expect(mockRefundUsageOnce).toHaveBeenCalledTimes(1);
  });

  it("never refunds repeated invalid-output failures and returns 429 on global upstream capacity", async () => {
    for (let i = 0; i < 3; i += 1) {
      mockGeneratePrompts.mockRejectedValueOnce(
        new PromptGenerationError(
          "OUTPUT_INVALID_ERROR",
          "Model returned malformed JSON.",
          {
            attempt: 2,
            maxAttempts: 2,
            errorCode: "OUTPUT_INVALID_ERROR",
          }
        )
      );

      const invalidResp = await POST(
        makeRequest({
          domain: "write-draft",
          userType: "student",
          idea: "Help me organize my reading notes",
        })
      );
      expect(invalidResp.status).toBe(500);
    }
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();

    mockGeneratePrompts.mockRejectedValueOnce(
      new PromptGenerationError("AI_ERROR", "We're at capacity today.", {
        attempt: 1,
        maxAttempts: 1,
        status: 429,
        errorCode: "GLOBAL_UPSTREAM_CAPACITY",
      })
    );
    const upstreamCapResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "student",
        idea: "Help me organize my reading notes",
      })
    );
    expect(upstreamCapResp.status).toBe(429);
    const upstreamCapJson = await upstreamCapResp.json();
    expect(upstreamCapJson.limitReached).toBe(true);
    expect(upstreamCapJson.blockedScope).toBe("global");
    expect(upstreamCapJson.error).toContain("at capacity today");
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();
  });

  it("returns 429 with reset time when daily limit is reached and refuses safely if limit check fails", async () => {
    mockReserveUsageSlot.mockResolvedValueOnce({
      allowed: false,
      blockedScope: "global",
      remaining: 0,
      limit: 5,
    });

    const cappedResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "student",
        idea: "Write a thank you note",
      })
    );
    expect(cappedResp.status).toBe(429);
    const cappedJson = await cappedResp.json();
    expect(cappedJson.limitReached).toBe(true);
    expect(cappedJson.blockedScope).toBe("global");
    expect(cappedJson.error).toContain("at capacity today");
    expect(mockGeneratePrompts).not.toHaveBeenCalled();

    mockReserveUsageSlot.mockRejectedValueOnce(new Error("DB offline"));
    const failClosedResp = await POST(
      makeRequest({
        domain: "write-draft",
        userType: "student",
        idea: "Write a thank you note",
      })
    );
    expect(failClosedResp.status).toBe(503);
    expect(mockGeneratePrompts).not.toHaveBeenCalled();
  });
});
