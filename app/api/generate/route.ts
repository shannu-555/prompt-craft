import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import {
  generatePrompts,
  PromptGenerationError,
} from "@/lib/ai/generate";
import { DOMAINS, getDomainById } from "@/lib/domains";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import { USAGE_RESET_LABEL } from "@/lib/limits";
import {
  BLOCKED_CONTENT_MESSAGE,
  isBlockedGenerationError,
  isSelfHarmInput,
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

const MAX_BODY_BYTES = 16 * 1024;
const MIN_IDEA_LENGTH = 5;
const MAX_IDEA_LENGTH = 2_000;
const MAX_ANSWER_LENGTH = 500;

const VALID_DOMAIN_IDS = new Set(DOMAINS.map((domain) => domain.id));

const RequestBodySchema = z.object({
  domain: z
    .string()
    .trim()
    .refine((value) => VALID_DOMAIN_IDS.has(value), {
      message: "Please choose a valid domain.",
    }),
  userType: z.enum(["student", "professional"], {
    error: "Please choose Student or Professional.",
  }),
  idea: z
    .string()
    .trim()
    .min(
      MIN_IDEA_LENGTH,
      `Please write an idea between ${MIN_IDEA_LENGTH} and ${MAX_IDEA_LENGTH} characters.`
    )
    .max(
      MAX_IDEA_LENGTH,
      `Please write an idea between ${MIN_IDEA_LENGTH} and ${MAX_IDEA_LENGTH} characters.`
    ),
  answers: z
    .record(
      z.string().trim().min(1).max(60),
      z
        .string()
        .trim()
        .max(
          MAX_ANSWER_LENGTH,
          `Each answer must be ${MAX_ANSWER_LENGTH} characters or fewer.`
        )
    )
    .optional()
    .default({}),
});

function logRequestResult(
  requestId: string,
  status: number,
  startedAt: number
): void {
  const durationMs = Date.now() - startedAt;
  console.info(
    `POST /api/generate requestId=${requestId} status=${status} durationMs=${durationMs}`
  );
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  if (!isAllowedOrigin(request)) {
    logRequestResult(requestId, 403, startedAt);
    return jsonNoStore(
      { error: "Requests from another origin are not allowed.", requestId },
      403
    );
  }

  const bodyResult = await readBoundedText(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    logRequestResult(requestId, 413, startedAt);
    return jsonNoStore(
      { error: "Request is too large. Please shorten your text.", requestId },
      413
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = bodyResult.text ? JSON.parse(bodyResult.text) : null;
  } catch {
    logRequestResult(requestId, 400, startedAt);
    return jsonNoStore({ error: "Invalid request format.", requestId }, 400);
  }

  const validatedBody = RequestBodySchema.safeParse(parsedJson);
  if (!validatedBody.success) {
    const firstMessage =
      validatedBody.error.issues[0]?.message ?? "Please check your inputs.";
    logRequestResult(requestId, 400, startedAt);
    return jsonNoStore({ error: firstMessage, requestId }, 400);
  }

  const domainConfig = getDomainById(validatedBody.data.domain);
  if (!domainConfig) {
    logRequestResult(requestId, 400, startedAt);
    return jsonNoStore(
      { error: "Please choose a valid domain.", requestId },
      400
    );
  }

  const allowedQuestionIds = new Set(domainConfig.questions.map((q) => q.id));
  const cleanAnswers: Record<string, string> = {};
  for (const [key, value] of Object.entries(validatedBody.data.answers)) {
    if (!allowedQuestionIds.has(key)) {
      logRequestResult(requestId, 400, startedAt);
      return jsonNoStore(
        {
          error: "One or more answer fields do not match this domain.",
          requestId,
        },
        400
      );
    }
    if (value.length > 0) {
      cleanAnswers[key] = value;
    }
  }

  let identity: UsageIdentity;
  let reservation: UsageReservation | null = null;
  let remainingAfterReserve = 0;
  let dailyLimit = 0;

  try {
    identity = await resolveUsageIdentity(request);
    const reserveResult = await reserveUsageSlot(identity, "generate");

    if (!reserveResult.allowed) {
      const message = formatLimitExceededMessage({
        kind: "generate",
        blockedScope: reserveResult.blockedScope,
        isSignedIn: identity.isSignedIn,
      });
      logRequestResult(requestId, 429, startedAt);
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
    // Fail closed if the usage check itself cannot run.
    logRequestResult(requestId, 503, startedAt);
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
    if (isSelfHarmInput(validatedBody.data.idea, cleanAnswers)) {
      shouldRefundOnFailure = false;
      logRequestResult(requestId, 422, startedAt);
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

    const result = await generatePrompts(
      {
        domain: domainConfig,
        userType: validatedBody.data.userType,
        idea: validatedBody.data.idea,
        answers: cleanAnswers,
      },
      {
        beforeModelAttempt: reserveUpstreamCallOrThrow,
      }
    );

    aiSucceeded = true;
    logRequestResult(requestId, 200, startedAt);
    const resp = jsonNoStore(
      {
        quick: result.quick,
        detailed: result.detailed,
        askFirst: result.askFirst,
        modelUsed: result.modelUsed,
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
      logRequestResult(requestId, 422, startedAt);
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
      logRequestResult(requestId, 429, startedAt);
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
        logRequestResult(requestId, 400, startedAt);
        const resp = jsonNoStore(
          { error: "Please check your idea and answers.", requestId },
          400
        );
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }

      const upstreamStatus = error.diagnostic?.status;
      if (upstreamStatus === 429 || upstreamStatus === 503) {
        logRequestResult(requestId, upstreamStatus, startedAt);
        const resp = jsonNoStore(
          {
            error: "AI is busy, please try again in a moment.",
            requestId,
          },
          upstreamStatus
        );
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }
    }

    logRequestResult(requestId, 500, startedAt);
    const resp = jsonNoStore(
      {
        error: "Could not create prompts right now. Please try again.",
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
