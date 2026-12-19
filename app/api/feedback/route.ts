import { NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/db/admin";
import { DOMAINS } from "@/lib/domains";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import { FEEDBACK_EDIT_WINDOW_HOURS } from "@/lib/limits";
import { TEMPLATE_VARIANTS } from "@/lib/templates";
import {
  attachGuestCookieIfNeeded,
  reserveFeedbackSessionSlot,
  resolveUsageIdentity,
} from "@/lib/usage";

const MAX_FEEDBACK_BODY_BYTES = 1024;
const VALID_DOMAIN_IDS = new Set(DOMAINS.map((domain) => domain.id));

const FeedbackBodySchema = z
  .object({
    domain: z
      .string()
      .trim()
      .refine((value) => VALID_DOMAIN_IDS.has(value), {
        message: "Invalid domain.",
      }),
    variant: z.enum(TEMPLATE_VARIANTS),
    rating: z.enum(["up", "down"]),
    feedbackId: z.string().uuid().optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore({ error: "Invalid origin." }, 403);
  }

  const bodyRead = await readBoundedText(request, MAX_FEEDBACK_BODY_BYTES);
  if (!bodyRead.ok) {
    return jsonNoStore({ error: "Request payload too large." }, 413);
  }

  let parsedJson: unknown;
  try {
    parsedJson = bodyRead.text ? JSON.parse(bodyRead.text) : null;
  } catch {
    return jsonNoStore({ error: "Invalid request format." }, 400);
  }

  const parsed = FeedbackBodySchema.safeParse(parsedJson);
  if (!parsed.success) {
    return jsonNoStore({ error: "Invalid feedback data." }, 400);
  }

  try {
    let identity;
    let allowed: boolean;
    try {
      identity = await resolveUsageIdentity(request);
      allowed = await reserveFeedbackSessionSlot(identity);
    } catch {
      // Fail closed if the feedback cap check itself cannot run.
      return jsonNoStore(
        { error: "Could not verify feedback limit right now." },
        503
      );
    }

    if (!allowed) {
      const resp = jsonNoStore(
        { error: "Feedback limit reached for this session." },
        429
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    const admin = createSupabaseAdminClient();

    if (parsed.data.feedbackId) {
      const cutoffIso = new Date(
        Date.now() - FEEDBACK_EDIT_WINDOW_HOURS * 60 * 60 * 1000
      ).toISOString();

      const { data, error } = await admin
        .from("feedback")
        .update({ rating: parsed.data.rating })
        .eq("id", parsed.data.feedbackId)
        .eq("domain", parsed.data.domain)
        .eq("variant", parsed.data.variant)
        .gte("created_at", cutoffIso)
        .select("id, rating")
        .maybeSingle();

      if (error) {
        const resp = jsonNoStore({ error: "Could not save feedback." }, 500);
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }

      if (!data) {
        const resp = jsonNoStore(
          { error: "Feedback item not found or can no longer be changed." },
          404
        );
        attachGuestCookieIfNeeded(resp, identity);
        return resp;
      }

      const resp = jsonNoStore(
        { feedbackId: data.id, rating: data.rating },
        200
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    const { data, error } = await admin
      .from("feedback")
      .insert({
        domain: parsed.data.domain,
        variant: parsed.data.variant,
        rating: parsed.data.rating,
      })
      .select("id, rating")
      .single();

    if (error || !data) {
      const resp = jsonNoStore({ error: "Could not save feedback." }, 500);
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    const resp = jsonNoStore(
      { feedbackId: data.id, rating: data.rating },
      201
    );
    attachGuestCookieIfNeeded(resp, identity);
    return resp;
  } catch {
    return jsonNoStore({ error: "Could not save feedback." }, 500);
  }
}
