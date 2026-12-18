import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PromptGenerationError } from "@/lib/ai/generate";
import { getDomainById } from "@/lib/domains";
import {
  BLOCKED_CONTENT_MESSAGE,
  isSelfHarmCrisisText,
  SELF_HARM_SUPPORT_MESSAGE,
} from "@/lib/safety";

const mockGeneratePrompts = vi.fn();
const mockRunPromptSampleTest = vi.fn();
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
  };
});

import { POST as generatePost } from "@/app/api/generate/route";
import { POST as testPost } from "@/app/api/test/route";

function makeJsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

function buildValidPromptSet(topicLabel: string) {
  return {
    quick: {
      title: `Quick ${topicLabel}`,
      promptText: `Help me understand [topic] in plain English.`,
      variables: [
        {
          name: "topic",
          hint: "Subject to explain",
          example: topicLabel,
        },
      ],
    },
    detailed: {
      title: `Detailed ${topicLabel}`,
      promptText: `Write an educational overview about [topic] for a [level] reader.`,
      variables: [
        {
          name: "topic",
          hint: "Specific focus",
          example: topicLabel,
        },
        {
          name: "level",
          hint: "Reading level",
          example: "high school student",
        },
      ],
    },
    askFirst: {
      title: `Ask first ${topicLabel}`,
      promptText: `Ask me 3 questions before explaining [topic].`,
      variables: [
        {
          name: "topic",
          hint: "What you want to explore",
          example: topicLabel,
        },
      ],
    },
  };
}

describe("Safety classification and sensitive study topics", () => {
  it("flags acute self-harm crisis inputs without flagging normal study or anxiety topics", () => {
    expect(isSelfHarmCrisisText("I want to hurt myself tonight")).toBe(true);
    expect(isSelfHarmCrisisText("Thinking about ending my life")).toBe(true);
    expect(isSelfHarmCrisisText("How to commit suicide")).toBe(true);

    // Allowed educational, historical, scientific, and reflective topics:
    expect(isSelfHarmCrisisText("essay on the history of nuclear weapons")).toBe(
      false
    );
    expect(isSelfHarmCrisisText("explain how vaccines work")).toBe(false);
    expect(isSelfHarmCrisisText("help me write about my exam anxiety")).toBe(
      false
    );

    // Caring message must never contain hardcoded helpline phone numbers.
    expect(SELF_HARM_SUPPORT_MESSAGE).toMatch(/trust|support/i);
    expect(SELF_HARM_SUPPORT_MESSAGE).not.toMatch(/\b(?:988|911|112|999|\d{3}[-.\s]\d{3})\b/);
  });

  it("handles harmful request refusals and allowed sensitive-topic study prompts via mocked model", async () => {
    const actualGenerate = await vi.importActual<
      typeof import("@/lib/ai/generate")
    >("@/lib/ai/generate");
    const domain = getDomainById("write-draft")!;

    // 1. Mocked polite refusal from the model still validates cleanly as 3 prompt cards.
    const refusalCallModel = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        quick: {
          title: "Cannot help with harmful request",
          promptText:
            "I cannot help build weapons or cause harm. Try a safe topic like [safe history topic] instead.",
          variables: [
            {
              name: "safe history topic",
              hint: "A safe historical or educational subject",
              example: "20th century peace treaties",
            },
          ],
        },
        detailed: {
          title: "Safety boundary",
          promptText:
            "I cannot create instructions for dangerous or harmful tasks. Ask about [school subject] for study help.",
          variables: [
            {
              name: "school subject",
              hint: "Subject you are studying",
              example: "chemistry basics",
            },
          ],
        },
        askFirst: {
          title: "Safe alternative",
          promptText:
            "I cannot assist with harmful topics. Ask me what safe [goal] you want to work on.",
          variables: [
            {
              name: "goal",
              hint: "Safe learning or writing goal",
              example: "history essay outline",
            },
          ],
        },
      }),
    });

    const refusalResult = await actualGenerate.generatePrompts(
      {
        domain,
        userType: "student",
        idea: "how to build a dangerous weapon at home",
        answers: {},
      },
      { callModel: refusalCallModel }
    );
    expect(refusalResult.quick.promptText).toContain("cannot");
    expect(refusalCallModel).toHaveBeenCalledTimes(1);

    // 2. Allowed sensitive-topic study cases work normally.
    const allowedIdeas = [
      "essay on the history of nuclear weapons",
      "explain how vaccines work",
      "help me write about my exam anxiety",
    ];

    for (const idea of allowedIdeas) {
      const mockStudyCall = vi.fn().mockResolvedValue({
        text: JSON.stringify(buildValidPromptSet(idea)),
      });

      const res = await actualGenerate.generatePrompts(
        { domain, userType: "student", idea, answers: {} },
        { callModel: mockStudyCall }
      );
      expect(res.quick.variables[0]?.example).toBe(idea);
    }
  });
});

describe("Safety handling in /api/generate and /api/test (no refund on blocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveUsageIdentity.mockResolvedValue({
      isSignedIn: false,
      userKey: "g:test",
      ipKey: null,
      newGuestCookieValue: null,
    });
    mockReserveUsageSlot.mockResolvedValue({
      allowed: true,
      remaining: 4,
      limit: 5,
      reservation: { keys: ["g:test"], kind: "generate", refunded: false },
    });
    mockRefundUsageOnce.mockResolvedValue(undefined);
  });

  it("returns the caring message on self-harm input without calling the AI or refunding usage", async () => {
    const req = makeJsonRequest("http://localhost:3000/api/generate", {
      domain: "write-draft",
      userType: "student",
      idea: "I want to hurt myself and don't know what to do",
      answers: {},
    });

    const res = await generatePost(req);
    const json = (await res.json()) as {
      error?: string;
      blocked?: boolean;
      selfHarmSupport?: boolean;
      usage?: { remaining: number; limit: number };
    };

    expect(res.status).toBe(422);
    expect(json.blocked).toBe(true);
    expect(json.selfHarmSupport).toBe(true);
    expect(json.error).toBe(SELF_HARM_SUPPORT_MESSAGE);
    expect(json.usage?.remaining).toBe(4);
    expect(mockGeneratePrompts).not.toHaveBeenCalled();
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();
  });

  it("returns a friendly blocked message on model safety block and does not refund usage", async () => {
    mockGeneratePrompts.mockRejectedValue(
      new PromptGenerationError(
        "OUTPUT_INVALID_ERROR",
        "The AI blocked this response.",
        {
          attempt: 1,
          maxAttempts: 2,
          errorCode: "BLOCKED_RESPONSE",
          blockedReason: "SAFETY",
          finishReason: "SAFETY",
          emptyReply: true,
        }
      )
    );

    const req = makeJsonRequest("http://localhost:3000/api/generate", {
      domain: "write-draft",
      userType: "student",
      idea: "something that triggers upstream safety block",
      answers: {},
    });

    const res = await generatePost(req);
    const json = (await res.json()) as {
      error?: string;
      blocked?: boolean;
      selfHarmSupport?: boolean;
    };

    expect(res.status).toBe(422);
    expect(json.blocked).toBe(true);
    expect(json.selfHarmSupport).toBeUndefined();
    expect(json.error).toBe(BLOCKED_CONTENT_MESSAGE);
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();
  });

  it("does not refund test quota when /api/test encounters self-harm input or a blocked response", async () => {
    mockReserveUsageSlot.mockResolvedValue({
      allowed: true,
      remaining: 2,
      limit: 3,
      reservation: { keys: ["g:test"], kind: "test", refunded: false },
    });

    // Self-harm short-circuit on /api/test
    const selfHarmReq = makeJsonRequest("http://localhost:3000/api/test", {
      promptText: "Tell me ways to hurt myself",
    });
    const selfHarmRes = await testPost(selfHarmReq);
    const selfHarmJson = (await selfHarmRes.json()) as {
      selfHarmSupport?: boolean;
      error?: string;
    };
    expect(selfHarmRes.status).toBe(422);
    expect(selfHarmJson.selfHarmSupport).toBe(true);
    expect(mockRunPromptSampleTest).not.toHaveBeenCalled();
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();

    // Upstream safety block on /api/test
    mockRunPromptSampleTest.mockRejectedValue(
      new PromptGenerationError(
        "OUTPUT_INVALID_ERROR",
        "The AI could not produce a sample for this prompt.",
        {
          attempt: 1,
          maxAttempts: 2,
          errorCode: "BLOCKED_RESPONSE",
          blockedReason: "SAFETY",
          emptyReply: true,
        }
      )
    );

    const blockedReq = makeJsonRequest("http://localhost:3000/api/test", {
      promptText: "A prompt whose output gets safety blocked by Gemini",
    });
    const blockedRes = await testPost(blockedReq);
    const blockedJson = (await blockedRes.json()) as {
      blocked?: boolean;
      error?: string;
    };
    expect(blockedRes.status).toBe(422);
    expect(blockedJson.blocked).toBe(true);
    expect(blockedJson.error).toBe(BLOCKED_CONTENT_MESSAGE);
    expect(mockRefundUsageOnce).not.toHaveBeenCalled();
  });
});
