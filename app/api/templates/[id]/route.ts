import { NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/db/server";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import {
  prepareUpdateTemplatePayload,
  sanitizeTemplateRow,
  UuidParamSchema,
} from "@/lib/templates";

const MAX_TEMPLATE_REQUEST_BYTES = 24 * 1024;
const TEMPLATE_COLUMNS =
  "id, domain, variant, title, body, variables, created_at, updated_at";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!UuidParamSchema.safeParse(id).success) {
    return jsonNoStore({ error: "Template not found." }, 404);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonNoStore(
        { error: "Please sign in to see your templates." },
        401
      );
    }

    const { data, error } = await supabase
      .from("templates")
      .select(TEMPLATE_COLUMNS)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error || !data) {
      return jsonNoStore({ error: "Template not found." }, 404);
    }

    return jsonNoStore(
      { template: sanitizeTemplateRow(data as Record<string, unknown>) },
      200
    );
  } catch {
    return jsonNoStore(
      { error: "Could not load this template right now." },
      500
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore(
      { error: "Requests from another origin are not allowed." },
      403
    );
  }

  const { id } = await context.params;
  if (!UuidParamSchema.safeParse(id).success) {
    return jsonNoStore({ error: "Template not found." }, 404);
  }

  const bodyRead = await readBoundedText(request, MAX_TEMPLATE_REQUEST_BYTES);
  if (!bodyRead.ok) {
    return jsonNoStore(
      { error: "Template is too large. Please shorten the text." },
      413
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = bodyRead.text ? JSON.parse(bodyRead.text) : null;
  } catch {
    return jsonNoStore({ error: "Invalid request format." }, 400);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonNoStore(
        { error: "Please sign in to update templates." },
        401
      );
    }

    const { data: existingRow, error: fetchError } = await supabase
      .from("templates")
      .select(TEMPLATE_COLUMNS)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError || !existingRow) {
      return jsonNoStore({ error: "Template not found." }, 404);
    }

    const existing = sanitizeTemplateRow(
      existingRow as Record<string, unknown>
    );
    const prepared = prepareUpdateTemplatePayload(parsedJson, existing.variables);
    if (!prepared.ok) {
      return jsonNoStore({ error: prepared.error }, 400);
    }

    const { data: updatedRow, error: updateError } = await supabase
      .from("templates")
      .update(prepared.data)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(TEMPLATE_COLUMNS)
      .maybeSingle();

    if (updateError || !updatedRow) {
      return jsonNoStore(
        { error: "Could not update this template right now." },
        500
      );
    }

    return jsonNoStore(
      { template: sanitizeTemplateRow(updatedRow as Record<string, unknown>) },
      200
    );
  } catch {
    return jsonNoStore(
      { error: "Could not update this template right now." },
      500
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore(
      { error: "Requests from another origin are not allowed." },
      403
    );
  }

  const { id } = await context.params;
  if (!UuidParamSchema.safeParse(id).success) {
    return jsonNoStore({ error: "Template not found." }, 404);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonNoStore(
        { error: "Please sign in to delete templates." },
        401
      );
    }

    const { data, error } = await supabase
      .from("templates")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      return jsonNoStore({ error: "Template not found." }, 404);
    }

    return jsonNoStore({ deleted: true }, 200);
  } catch {
    return jsonNoStore(
      { error: "Could not delete this template right now." },
      500
    );
  }
}
