import { NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/db/admin";
import { createSupabaseServerClient } from "@/lib/db/server";
import { DOMAINS } from "@/lib/domains";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import { TEMPLATE_VARIANTS } from "@/lib/templates";
import {
  attachGuestCookieIfNeeded,
  reserveEventSlot,
  resolveUsageIdentity,
} from "@/lib/usage";

const MAX_EVENT_BODY_BYTES = 1024;
const VALID_DOMAIN_IDS = new Set(DOMAINS.map((domain) => domain.id));

const EventBodySchema = z
  .object({
    name: z.enum(["copy", "save", "reuse"]),
    domain: z
      .string()
      .trim()
      .refine((value) => VALID_DOMAIN_IDS.has(value), {
        message: "Invalid domain.",
      })
      .optional(),
    variant: z.enum(TEMPLATE_VARIANTS).optional(),
    anonymousSessionId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{8,128}$/, "Invalid session id."),
  })
  .strict();

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore({ error: "Invalid origin." }, 403);
  }

  const bodyRead = await readBoundedText(request, MAX_EVENT_BODY_BYTES);
  if (!bodyRead.ok) {
    return jsonNoStore({ error: "Event payload too large." }, 413);
  }

  let parsedJson: unknown;
  try {
    parsedJson = bodyRead.text ? JSON.parse(bodyRead.text) : null;
  } catch {
    return jsonNoStore({ error: "Invalid event format." }, 400);
  }

  const parsed = EventBodySchema.safeParse(parsedJson);
  if (!parsed.success) {
    return jsonNoStore({ error: "Invalid event payload." }, 400);
  }

  try {
    const identity = await resolveUsageIdentity(request);
    const allowed = await reserveEventSlot(identity);
    if (!allowed) {
      const resp = jsonNoStore(
        { error: "Daily activity tracking limit reached." },
        429
      );
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    let userId: string | null = null;
    try {
      const serverSupabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await serverSupabase.auth.getUser();
      userId = user?.id ?? null;
    } catch {
      userId = null;
    }

    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("events").insert({
      name: parsed.data.name,
      domain: parsed.data.domain ?? null,
      variant: parsed.data.variant ?? null,
      anonymous_session_id: parsed.data.anonymousSessionId,
      user_id: userId,
    });

    if (error) {
      const resp = jsonNoStore({ error: "Could not record event." }, 500);
      attachGuestCookieIfNeeded(resp, identity);
      return resp;
    }

    const resp = jsonNoStore({ ok: true }, 201);
    attachGuestCookieIfNeeded(resp, identity);
    return resp;
  } catch {
    // Fail closed if the usage/cap check cannot run.
    return jsonNoStore({ error: "Could not verify event limits." }, 503);
  }
}
