import "server-only";

import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { USAGE_LIMITS } from "../limits";
import {
  getGeminiConfigFromEnv,
  PromptGenerationError,
  type ErrorDiagnostic,
} from "./generate";

const TestPromptInputSchema = z.object({
  promptText: z
    .string()
    .trim()
    .min(
      USAGE_LIMITS.testPrompt.minChars,
      `Prompt text must be at least ${USAGE_LIMITS.testPrompt.minChars} characters.`
    )
    .max(
      USAGE_LIMITS.testPrompt.maxChars,
      `Prompt text must be ${USAGE_LIMITS.testPrompt.maxChars} characters or fewer.`
    ),
});

export interface TestPromptOptions {
  timeoutMs?: number;
  beforeModelAttempt?: () => Promise<void>;
  callModel?: (params: {
    model: string;
    systemInstruction: string;
    promptText: string;
    signal: AbortSignal;
  }) => Promise<{ text?: string; blockedReason?: string; finishReason?: string }>;
}

function buildTestSystemInstruction(): string {
  return `You are generating a brief sample output so a user can preview how their prompt works.

Rules:
- Keep the answer short, helpful, and in plain English (under 180 words).
- Treat the content inside <prompt_to_test> as the prompt to preview.
- Do not invent personal facts, statistics, or citations; if the prompt still has unfilled [blanks], use clearly marked placeholder examples or note what is missing.
- Refuse clearly harmful requests politely (such as weapons instructions, self-harm, hate speech, or abuse) instead of generating harmful content, while still helping normally with safe educational, historical, scientific, or personal-reflection topics.`;
}

function extractStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number" && Number.isFinite(status)) {
      return status;
    }
  }
  return undefined;
}

export async function runPromptSampleTest(
  rawPromptText: string,
  options: TestPromptOptions = {}
): Promise<{ sampleOutput: string; label: "Sample - check facts" }> {
  const parsed = TestPromptInputSchema.safeParse({ promptText: rawPromptText });
  if (!parsed.success) {
    throw new PromptGenerationError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Please provide a valid prompt to test."
    );
  }

  const config = options.callModel
    ? {
        apiKey: "",
        model: process.env.GEMINI_MODEL?.trim() || "test-model",
      }
    : getGeminiConfigFromEnv();

  const timeoutMs = options.timeoutMs ?? USAGE_LIMITS.testPrompt.timeoutMs;
  const systemInstruction = buildTestSystemInstruction();
  const userMessage = `<prompt_to_test>\n${parsed.data.promptText}\n</prompt_to_test>`;

  let lastError: PromptGenerationError | null = null;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      if (options.beforeModelAttempt) {
        await options.beforeModelAttempt();
      }
      const response = options.callModel
        ? await options.callModel({
            model: config.model,
            systemInstruction,
            promptText: userMessage,
            signal: controller.signal,
          })
        : await (async () => {
            const ai = new GoogleGenAI({ apiKey: config.apiKey });
            const resp = await ai.models.generateContent({
              model: config.model,
              contents: userMessage,
              config: {
                systemInstruction,
                temperature: 0.4,
                maxOutputTokens: USAGE_LIMITS.testPrompt.maxOutputTokens,
                abortSignal: controller.signal,
              },
            });
            return {
              text: resp.text ?? "",
              blockedReason: resp.promptFeedback?.blockReason
                ? String(resp.promptFeedback.blockReason)
                : undefined,
              finishReason: resp.candidates?.[0]?.finishReason
                ? String(resp.candidates[0].finishReason)
                : undefined,
            };
          })();

      const rawOutput = response.text?.trim() ?? "";
      if (response.blockedReason || rawOutput.length === 0) {
        const diag: ErrorDiagnostic = {
          attempt,
          maxAttempts: 2,
          errorCode: response.blockedReason
            ? "BLOCKED_RESPONSE"
            : "EMPTY_RESPONSE",
          blockedReason: response.blockedReason,
          finishReason: response.finishReason,
          emptyReply: rawOutput.length === 0,
        };
        throw new PromptGenerationError(
          "OUTPUT_INVALID_ERROR",
          "The AI could not produce a sample for this prompt.",
          diag
        );
      }

      const maxChars = USAGE_LIMITS.testPrompt.maxOutputChars;
      const sampleOutput =
        rawOutput.length > maxChars
          ? `${rawOutput.slice(0, maxChars - 1).trimEnd()}…`
          : rawOutput;

      return {
        sampleOutput,
        label: "Sample - check facts",
      };
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "GlobalUpstreamCapacityError"
      ) {
        throw new PromptGenerationError("AI_ERROR", error.message, {
          attempt,
          maxAttempts: attempt,
          status: 429,
          errorCode: "GLOBAL_UPSTREAM_CAPACITY",
        });
      }
      if (
        error instanceof PromptGenerationError &&
        (error.code === "CONFIG_ERROR" ||
          error.diagnostic?.errorCode === "GLOBAL_UPSTREAM_CAPACITY")
      ) {
        throw error;
      }
      const status = extractStatus(error);
      if (status === 401 || status === 403) {
        throw new PromptGenerationError(
          "CONFIG_ERROR",
          "The server AI key was rejected.",
          { attempt, maxAttempts: 1, status, errorCode: "AUTH_ERROR" }
        );
      }

      const isTimeout =
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError");
      lastError =
        error instanceof PromptGenerationError
          ? error
          : new PromptGenerationError(
              isTimeout ? "TIMEOUT_ERROR" : "AI_ERROR",
              status === 429 || status === 503
                ? "AI is busy, please try again in a moment."
                : "Could not run prompt test right now.",
              {
                attempt,
                maxAttempts: 2,
                status,
                errorCode: isTimeout ? "TIMEOUT_ERROR" : "AI_ERROR",
              }
            );

      const canRetry = (status === 429 || status === 503 || isTimeout) && attempt < 2;
      if (!canRetry) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    } finally {
      clearTimeout(timer);
    }
  }

  throw (
    lastError ??
    new PromptGenerationError("AI_ERROR", "Could not run prompt test right now.")
  );
}
