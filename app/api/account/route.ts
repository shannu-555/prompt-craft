import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AccountDeletionError,
  deleteAccountData,
} from "@/lib/db/delete-account";
import { createSupabaseServerClient } from "@/lib/db/server";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import { GUEST_COOKIE_NAME } from "@/lib/limits";

const MAX_DELETE_BODY_BYTES = 2048;

const DeleteAccountSchema = z
  .object({
    confirmation: z.literal("DELETE"),
  })
  .strict();

function clearSessionCookies(
  request: NextRequest,
  response: NextResponse
): void {
  const isProd = process.env.NODE_ENV === "production";

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      response.cookies.set(cookie.name, "", {
        path: "/",
        maxAge: 0,
        sameSite: "lax",
        secure: isProd,
      });
    }
  }

  response.cookies.set(GUEST_COOKIE_NAME, "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
  });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore({ error: "Invalid request origin." }, 403);
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonNoStore(
      { error: "Please sign in to delete your account." },
      401
    );
  }

  const bounded = await readBoundedText(request, MAX_DELETE_BODY_BYTES);
  if (!bounded.ok) {
    return jsonNoStore({ error: "Request body is too large." }, 413);
  }

  let rawJson: unknown;
  try {
    rawJson = bounded.text ? JSON.parse(bounded.text) : {};
  } catch {
    return jsonNoStore({ error: "Request body must be valid JSON." }, 400);
  }

  const parsed = DeleteAccountSchema.safeParse(rawJson);
  if (!parsed.success) {
    return jsonNoStore(
      { error: "Type DELETE to confirm deleting your account." },
      400
    );
  }

  try {
    await deleteAccountData({ userId: user.id });
    console.info("[api/account] DELETE 200");
    const response = jsonNoStore({ deleted: true }, 200);
    clearSessionCookies(request, response);
    return response;
  } catch (error) {
    if (error instanceof AccountDeletionError) {
      console.error(`[api/account] DELETE failed step=${error.step}`);
      return jsonNoStore({ error: error.message, step: error.step }, 500);
    }

    console.error("[api/account] DELETE failed step=unknown");
    return jsonNoStore(
      {
        error:
          "Could not delete your account right now. Please try again shortly.",
      },
      500
    );
  }
}
