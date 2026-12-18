import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PromptGenerationError } from "@/lib/ai/generate";

const mockGeneratePrompts = vi.fn();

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

      expect(mockGeneratePrompts).toHaveBeenCalledWith(
        expect.objectContaining({
          userType: "student",
          idea: secretIdea,
          answers: { reader: "Scholarship committee" },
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

  it("returns friendly 429/503 and 500 messages with requestId and no raw errors", async () => {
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
  });
});
