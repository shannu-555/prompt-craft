import { describe, expect, it, vi } from "vitest";
import {
  AI_GENERATION_LIMITS,
  extractBlanksFromPrompt,
  extractRetryDelayMs,
  generatePrompts,
  normalizeBlankName,
  PromptGenerationError,
  validateGenerateInput,
  validateOutputForDomain,
} from "../lib/ai/generate";
import { getDomainById } from "../lib/domains";

function makeValidOutput(overrides?: {
  quickText?: string;
  quickVars?: Array<{ name: string; hint: string; example: string }>;
  detailedText?: string;
  detailedVars?: Array<{ name: string; hint: string; example: string }>;
  askFirstText?: string;
  askFirstVars?: Array<{ name: string; hint: string; example: string }>;
}) {
  return {
    quick: {
      title: "Quick draft prompt",
      promptText:
        overrides?.quickText ??
        "Write an email for [audience] using a clear format.",
      variables: overrides?.quickVars ?? [
        {
          name: "audience",
          hint: "Who will read this",
          example: "Hiring manager",
        },
      ],
    },
    detailed: {
      title: "Detailed draft prompt",
      promptText:
        overrides?.detailedText ??
        "Write an email for [audience] in a [tone] tone. Say when unsure.",
      variables: overrides?.detailedVars ?? [
        {
          name: "audience",
          hint: "Who will read this",
          example: "Hiring manager",
        },
        {
          name: "tone",
          hint: "Style of voice",
          example: "Polite and clear",
        },
      ],
    },
    askFirst: {
      title: "Ask me first prompt",
      promptText:
        overrides?.askFirstText ??
        "Ask me 3 short questions about [topic] before writing.",
      variables: overrides?.askFirstVars ?? [
        {
          name: "topic",
          hint: "Subject of the message",
          example: "Summer internship",
        },
      ],
    },
  };
}

describe("validateGenerateInput", () => {
  it("rejects empty or whitespace-only ideas and unknown domains", () => {
    expect(() =>
      validateGenerateInput({
        domain: "write-draft",
        userType: "student",
        idea: "   ",
      })
    ).toThrowError(PromptGenerationError);

    expect(() =>
      validateGenerateInput({
        domain: "unknown-domain",
        userType: "professional",
        idea: "Write a weekly update",
      })
    ).toThrowError(/Unknown domain/);
  });

  it("resolves domain and trims non-empty answers", () => {
    const validated = validateGenerateInput({
      domain: "write-draft",
      userType: "student",
      idea: "  Apply for an internship  ",
      answers: {
        reader: "  Hiring manager  ",
        tone: "   ",
      },
    });

    expect(validated.domain.id).toBe("write-draft");
    expect(validated.idea).toBe("Apply for an internship");
    expect(validated.answers).toEqual({ reader: "Hiring manager" });
  });
});

describe("source-of-truth blank extraction and matching", () => {
  it("matches blanks ignoring case, spaces, underscores, and hyphens", () => {
    expect(normalizeBlankName("type_of_text")).toBe("type of text");
    expect(normalizeBlankName("Type-Of-Text")).toBe("type of text");
    expect(normalizeBlankName("  [ Type   of  text ]  ")).toBe("type of text");

    const domain = getDomainById("write-draft")!;
    const output = makeValidOutput({
      quickText:
        "Edit [type of text] for [Target-Audience] and keep [type_of_text] clear. Missing hint: [word count].",
      quickVars: [
        {
          name: "type_of_text",
          hint: "Kind of document",
          example: "Lab report",
        },
        {
          name: "target_audience",
          hint: "Who reads it",
          example: "Professor",
        },
        {
          name: "extra_unused_var",
          hint: "Should be ignored",
          example: "Ignored",
        },
      ],
    });

    const parsed = validateOutputForDomain(output, domain);
    expect(parsed.quick.variables).toEqual([
      {
        name: "type of text",
        hint: "Kind of document",
        example: "Lab report",
      },
      {
        name: "Target-Audience",
        hint: "Who reads it",
        example: "Professor",
      },
      {
        name: "word count",
        hint: "Fill in word count",
        example: "Your word count",
      },
    ]);
  });

  it("ignores digits-only, long bracketed text (>60 chars), and [citation] unless declared", () => {
    const longBracket = "a".repeat(65);
    const found = extractBlanksFromPrompt(
      `Use [topic], source [1], note [2, 3], [citation], and [${longBracket}].`
    );
    expect([...found]).toEqual(["topic"]);

    const withCitation = extractBlanksFromPrompt(
      "Use [topic], [1], and [citation].",
      new Set(["topic", "citation", "1"])
    );
    expect([...withCitation]).toEqual(["topic", "citation"]);
  });

  it("requires [paste your text here] for Improve & Edit and Summarize", () => {
    const improveDomain = getDomainById("improve-edit")!;
    expect(() =>
      validateOutputForDomain(makeValidOutput(), improveDomain)
    ).toThrowError(/\[paste your text here\]/);

    const summarizeDomain = getDomainById("summarize")!;
    const validSummarize = makeValidOutput({
      quickText: "Summarize for [audience].\n[paste your text here]",
      quickVars: [{ name: "audience", hint: "Reader", example: "Study group" }],
      detailedText:
        "Summarize for [audience] in [tone] tone.\n[Paste Your Text Here]",
      detailedVars: [
        { name: "audience", hint: "Reader", example: "Team" },
        { name: "tone", hint: "Tone", example: "Concise" },
      ],
      askFirstText: "Ask about [topic] first.\n[paste_your_text_here]",
      askFirstVars: [
        { name: "topic", hint: "Focus", example: "Key decisions" },
      ],
    });

    const parsed = validateOutputForDomain(validSummarize, summarizeDomain);
    expect(parsed.quick.variables.map((v) => v.name)).toEqual([
      "audience",
      "paste your text here",
    ]);
    expect(parsed.quick.variables[1].hint).toBe(
      "Paste the full text you want to work on"
    );
  });
});

describe("retry, rate limit delay, total time limit, and fallback model", () => {
  it("exposes default 65s total limit and growing waits in one config object", () => {
    expect(AI_GENERATION_LIMITS.maxTotalTimeMs).toBe(65_000);
    expect(AI_GENERATION_LIMITS.rateLimitBackoffMs).toEqual([3_000, 8_000]);
    expect(AI_GENERATION_LIMITS.maxAttemptsRateLimitOrOverload).toBe(3);
    expect(AI_GENERATION_LIMITS.maxAttemptsOtherErrors).toBe(2);
  });

  it("parses retry delay from 429 error and caps at maxRetryDelayMs", () => {
    const errWithJson = Object.assign(
      new Error('{"error":{"details":[{"retryDelay":"12s"}]}}'),
      { status: 429 }
    );
    expect(extractRetryDelayMs(errWithJson, 30_000)).toBe(12_000);
    expect(extractRetryDelayMs(errWithJson, 5_000)).toBe(5_000);
  });

  it("allows up to 3 attempts on 429/503 and succeeds on the 3rd attempt", async () => {
    const modelsCalled: string[] = [];
    const result = await generatePrompts(
      {
        domain: "write-draft",
        userType: "professional",
        idea: "Write a project delay email",
      },
      {
        model: "primary-model",
        limits: {
          rateLimitBackoffMs: [1, 2],
          jitterMaxMs: 0,
        },
        callModel: async ({ model }) => {
          modelsCalled.push(model);
          if (modelsCalled.length < 3) {
            throw Object.assign(new Error("Rate limit"), { status: 429 });
          }
          return JSON.stringify(makeValidOutput());
        },
      }
    );

    expect(modelsCalled).toEqual([
      "primary-model",
      "primary-model",
      "primary-model",
    ]);
    expect(result.modelUsed).toBe("primary-model");
    expect(result.quick.title).toBe("Quick draft prompt");
  });

  it("limits bad or blocked output to 1 retry (2 attempts max)", async () => {
    let calls = 0;
    const secretIdea = "UNIQUE_USER_IDEA_DO_NOT_ECHO";

    await expect(
      generatePrompts(
        {
          domain: "write-draft",
          userType: "student",
          idea: secretIdea,
        },
        {
          limits: { badOutputRetryDelayMs: 0 },
          callModel: async () => {
            calls += 1;
            return {
              text: "",
              blockedReason: "SAFETY",
              finishReason: "SAFETY",
            };
          },
        }
      )
    ).rejects.toSatisfy((error: unknown) => {
      if (!(error instanceof PromptGenerationError)) return false;
      expect(error.message).not.toContain(secretIdea);
      expect(error.message).toContain("attempt=2/2");
      expect(error.message).toContain("blocked=SAFETY");
      expect(error.message).toContain("finishReason=SAFETY");
      expect(error.message).toContain("empty=yes");
      return true;
    });

    expect(calls).toBe(2);
  });

  it("tries fallbackModel once when primary still returns 503 after 3 attempts", async () => {
    const modelsCalled: string[] = [];
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    try {
      const result = await generatePrompts(
        {
          domain: "write-draft",
          userType: "professional",
          idea: "Write a team status note",
        },
        {
          model: "primary-model",
          fallbackModel: "fallback-model",
          limits: {
            rateLimitBackoffMs: [1, 1],
            jitterMaxMs: 0,
          },
          callModel: async ({ model }) => {
            modelsCalled.push(model);
            if (model === "primary-model") {
              throw Object.assign(new Error("Service unavailable"), {
                status: 503,
              });
            }
            return JSON.stringify(makeValidOutput());
          },
        }
      );

      expect(modelsCalled).toEqual([
        "primary-model",
        "primary-model",
        "primary-model",
        "fallback-model",
      ]);
      expect(result.modelUsed).toBe("fallback-model");
      expect(infoSpy).toHaveBeenCalledWith(
        "[ai] Model answered: fallback-model"
      );
    } finally {
      infoSpy.mockRestore();
    }
  });

  it("skips fallbackModel when empty or when primary fails with 429", async () => {
    const modelsCalled: string[] = [];

    await expect(
      generatePrompts(
        {
          domain: "write-draft",
          userType: "student",
          idea: "Write a thank-you email",
        },
        {
          model: "primary-model",
          fallbackModel: "fallback-model",
          limits: {
            rateLimitBackoffMs: [1, 1],
            jitterMaxMs: 0,
          },
          callModel: async ({ model }) => {
            modelsCalled.push(model);
            throw Object.assign(new Error("Rate limit"), { status: 429 });
          },
        }
      )
    ).rejects.toThrowError(/status=429/);

    expect(modelsCalled).toEqual([
      "primary-model",
      "primary-model",
      "primary-model",
    ]);
  });

  it("stops retrying when total time limit would be exceeded", async () => {
    let calls = 0;

    await expect(
      generatePrompts(
        {
          domain: "write-draft",
          userType: "student",
          idea: "Write a thank-you email",
        },
        {
          limits: {
            maxTotalTimeMs: 40,
            attemptTimeoutMs: 40,
            rateLimitBackoffMs: [500, 1_000],
            jitterMaxMs: 0,
          },
          callModel: async () => {
            calls += 1;
            throw Object.assign(new Error("Overloaded"), { status: 503 });
          },
        }
      )
    ).rejects.toThrowError(/TOTAL_TIMEOUT/);

    expect(calls).toBe(1);
  });
});
