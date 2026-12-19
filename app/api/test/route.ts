import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { PromptGenerationError } from "@/lib/ai/generate";
import { runPromptSampleTest } from "@/lib/ai/test-prompt";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import { USAGE_LIMITS, USAGE_RESET_LABEL } from "@/lib/limits";
import {
  BLOCKED_CONTENT_MESSAGE,
  isBlockedGenerationError,
  isSelfHarmCrisisText,
  SELF_HARM_SUPPORT_MESSAGE,
} from "@/lib/safety";
import {
  attachGuestCookieIfNeeded,
  formatGlobalCapacityMessage,
  formatLimitExceededMessage,
  getNextIndiaMidnightIso,
  isProviderFailureForRefund,
  refundUsageOnce,
  reserveUpstreamCallOrThrow,
  reserveUsageSlot,
  resolveUsageIdentity,
  type UsageIdentity,
  type UsageReservation,
} from "@/lib/usage";

const MAX_TEST_BODY_BYTES = 16 * 1024;

const TestRequestSchema = z
  .object({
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
  })
  .strict();

function logTestResult(
  requestId: string,
  status: number,
  startedAt: number
): void {
  const durationMs = Date.now() - startedAt;
  console.info(
    `POST /api/test requestId=${requestId} status=${status} durationMs=${durationMs}`
  );
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  if (!isAllowedOrigin(request)) {
    logTestResult(requestId, 403, startedAt);
    return jsonNoStore(
      { error: "Requests from another origin are not allowed.", requestId },
      403
    );
  }

  const bodyResult = await readBoundedText(request, MAX_TEST_BODY_BYTES);
  if (!bodyResult.ok) {
    logTestResult(requestId, 413, startedAt);
    return jsonNoStore(
      { error: "Prompt is too large to test.", requestId },
      413
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = bodyResult.text ? JSON.parse(bodyResult.text) : null;
  } catch {
    logTestResult(requestId, 400, startedAt);
    return jsonNoStore({ error: "Invalid request format.", requestId }, 400);
  }

  const parsedBody = TestRequestSchema.safeParse(parsedJson);
  if (!parsedBody.success) {
    logTestResult(requestId, 400, startedAt);
    return jsonNoStore(
      {
        error:
          parsedBody.error.issues[0]?.message ?? "Please check your prompt text.",
        requestId,
      },
      400
    );
  }

  let identity: UsageIdentity;
  let reservation: UsageReservation | null = null;
  let remainingAfterReserve = 0;
  let dailyLimit = 0;

  try {
    identity = await resolveUsageIdentity(request);
    const reserveResult = await reserveUsageSlot(identity, "test");

    if (!reserveResult.allowed) {
      const message = formatLimitExceededMessage({
        kind: "test",
        blockedScope: reserveResult.blockedScope,
        isSignedIn: identity.isSignedIn,
      });
      logTestResult(requestId, 429, startedAt);
      const resp = jsonNoStore(
        {
          error: message,
          limitReached: true,
          blockedScope: reserveResult.blockedScope,
          resetAt: getNextIndiaMidnightIso(),
          resetLabel: USAGE_RESET_LABEL,
          requestId,
        },
        429
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    reservation = reserveResult.reservation;
    remainingAfterReserve = reserveResult.remaining;
    dailyLimit = reserveResult.limit;
  } catch {
    logTestResult(requestId, 503, startedAt);
    return jsonNoStore(
      {
        error: "Could not verify daily limits right now. Please try again.",
        requestId,
      },
      503
    );
  }

  let aiSucceeded = false;
  let shouldRefundOnFailure = true;

  try {
    if (isSelfHarmCrisisText(parsedBody.data.promptText)) {
      shouldRefundOnFailure = false;
      logTestResult(requestId, 422, startedAt);
      const resp = jsonNoStore(
        {
          error: SELF_HARM_SUPPORT_MESSAGE,
          blocked: true,
          selfHarmSupport: true,
          usage: {
            remaining: remainingAfterReserve,
            limit: dailyLimit,
            resetAt: getNextIndiaMidnightIso(),
            resetLabel: USAGE_RESET_LABEL,
          },
          requestId,
        },
        422
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    const result = await runPromptSampleTest(parsedBody.data.promptText, {
      beforeModelAttempt: reserveUpstreamCallOrThrow,
    });
    aiSucceeded = true;

    logTestResult(requestId, 200, startedAt);
    const resp = jsonNoStore(
      {
        sampleOutput: result.sampleOutput,
        label: result.label,
        usage: {
          remaining: remainingAfterReserve,
          limit: dailyLimit,
          resetAt: getNextIndiaMidnightIso(),
          resetLabel: USAGE_RESET_LABEL,
        },
      },
      200
    );
    attachGuestCookieIfNeeded(resp, identity);
    return resp;
  } catch (error) {
    shouldRefundOnFailure = isProviderFailureForRefund(error);

    if (isBlockedGenerationError(error)) {
      shouldRefundOnFailure = false;
      logTestResult(requestId, 422, startedAt);
      const resp = jsonNoStore(
        {
          error: BLOCKED_CONTENT_MESSAGE,
          blocked: true,
          usage: {
            remaining: remainingAfterReserve,
            limit: dailyLimit,
            resetAt: getNextIndiaMidnightIso(),
            resetLabel: USAGE_RESET_LABEL,
          },
          requestId,
        },
        422
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    if (
      error instanceof PromptGenerationError &&
      error.diagnostic?.errorCode === "GLOBAL_UPSTREAM_CAPACITY"
    ) {
      shouldRefundOnFailure = false;
      logTestResult(requestId, 429, startedAt);
      const resp = jsonNoStore(
        {
          error: formatGlobalCapacityMessage(),
          limitReached: true,
          blockedScope: "global",
          resetAt: getNextIndiaMidnightIso(),
          resetLabel: USAGE_RESET_LABEL,
          requestId,
        },
        429
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    if (error instanceof PromptGenerationError) {
      if (error.code === "VALIDATION_ERROR") {
        shouldRefundOnFailure = false;
        logTestResult(requestId, 400, startedAt);
        const resp = jsonNoStore(
          { error: "Please check your prompt text.", requestId },
          400
        );
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }

      const upstreamStatus = error.diagnostic?.status;
      if (upstreamStatus === 429 || upstreamStatus === 503) {
        logTestResult(requestId, upstreamStatus, startedAt);
        const resp = jsonNoStore(
          { error: "AI is busy, please try again in a moment.", requestId },
          upstreamStatus
        );
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }
    }

    logTestResult(requestId, 500, startedAt);
    const resp = jsonNoStore(
      {
        error: "Could not run prompt test right now. Please try again.",
        requestId,
      },
      500
    );
    attachGuestCookieIfNeeded(resp, identity);
    return resp;
  } finally {
    if (reservation && !aiSucceeded && shouldRefundOnFailure) {
      await refundUsageOnce(reservation);
    }
  }
}
