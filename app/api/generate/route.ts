import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  generatePrompts,
  PromptGenerationError,
} from "@/lib/ai/generate";
import { DOMAINS, getDomainById } from "@/lib/domains";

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

function jsonNoStore(
  payload: unknown,
  status: number
): NextResponse<unknown> {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

function getExpectedHost(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    return forwardedHost.toLowerCase();
  }
  const hostHeader = request.headers.get("host")?.trim();
  if (hostHeader) {
    return hostHeader.toLowerCase();
  }
  return request.nextUrl.host.toLowerCase();
}

function isAllowedOrigin(request: NextRequest): boolean {
  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const expectedHost = getExpectedHost(request);
  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer")?.trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return refererHost === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

async function readBoundedText(
  request: NextRequest,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(merged) };
}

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
    return jsonNoStore(
      { error: "Invalid request format.", requestId },
      400
    );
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
    return jsonNoStore({ error: "Please choose a valid domain.", requestId }, 400);
  }

  const allowedQuestionIds = new Set(domainConfig.questions.map((q) => q.id));
  const cleanAnswers: Record<string, string> = {};
  for (const [key, value] of Object.entries(validatedBody.data.answers)) {
    if (!allowedQuestionIds.has(key)) {
      logRequestResult(requestId, 400, startedAt);
      return jsonNoStore(
        { error: "One or more answer fields do not match this domain.", requestId },
        400
      );
    }
    if (value.length > 0) {
      cleanAnswers[key] = value;
    }
  }

  try {
    const result = await generatePrompts({
      domain: domainConfig,
      userType: validatedBody.data.userType,
      idea: validatedBody.data.idea,
      answers: cleanAnswers,
    });

    logRequestResult(requestId, 200, startedAt);
    return jsonNoStore(
      {
        quick: result.quick,
        detailed: result.detailed,
        askFirst: result.askFirst,
        modelUsed: result.modelUsed,
      },
      200
    );
  } catch (error) {
    if (error instanceof PromptGenerationError) {
      if (error.code === "VALIDATION_ERROR") {
        logRequestResult(requestId, 400, startedAt);
        return jsonNoStore(
          { error: "Please check your idea and answers.", requestId },
          400
        );
      }

      const upstreamStatus = error.diagnostic?.status;
      if (upstreamStatus === 429 || upstreamStatus === 503) {
        logRequestResult(requestId, upstreamStatus, startedAt);
        return jsonNoStore(
          {
            error: "AI is busy, please try again in a moment.",
            requestId,
          },
          upstreamStatus
        );
      }
    }

    logRequestResult(requestId, 500, startedAt);
    return jsonNoStore(
      {
        error: "Could not create prompts right now. Please try again.",
        requestId,
      },
      500
    );
  }
}
