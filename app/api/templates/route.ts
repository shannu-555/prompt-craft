import { NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/db/server";
import { isAllowedOrigin, jsonNoStore, readBoundedText } from "@/lib/http";
import {
  MAX_TEMPLATES_PER_USER,
  prepareCreateTemplatePayload,
  sanitizeTemplateRow,
} from "@/lib/templates";

const MAX_TEMPLATE_REQUEST_BYTES = 24 * 1024;
const TEMPLATE_COLUMNS =
  "id, domain, variant, title, body, variables, created_at, updated_at";

export async function GET() {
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
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return jsonNoStore(
        { error: "Could not load your templates right now." },
        500
      );
    }

    const templates = (data ?? []).map((row) =>
      sanitizeTemplateRow(row as Record<string, unknown>)
    );
    return jsonNoStore({ templates }, 200);
  } catch {
    return jsonNoStore(
      { error: "Could not load your templates right now." },
      500
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return jsonNoStore(
      { error: "Requests from another origin are not allowed." },
      403
    );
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

  const prepared = prepareCreateTemplatePayload(parsedJson);
  if (!prepared.ok) {
    return jsonNoStore({ error: prepared.error }, 400);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonNoStore(
        { error: "Please sign in to save templates." },
        401
      );
    }

    const { count, error: countError } = await supabase
      .from("templates")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);

    if (countError) {
      return jsonNoStore(
        { error: "Could not save your template right now." },
        500
      );
    }

    if ((count ?? 0) >= MAX_TEMPLATES_PER_USER) {
      return jsonNoStore(
        {
          error: `You can save up to ${MAX_TEMPLATES_PER_USER} templates. Delete an old template before saving a new one.`,
        },
        400
      );
    }

    const { data, error } = await supabase
      .from("templates")
      .insert({
        user_id: user.id,
        domain: prepared.data.domain,
        variant: prepared.data.variant,
        title: prepared.data.title,
        body: prepared.data.body,
        variables: prepared.data.variables,
      })
      .select(TEMPLATE_COLUMNS)
      .single();

    if (error || !data) {
      if (error?.code === "23514") {
        return jsonNoStore(
          {
            error: `You can save up to ${MAX_TEMPLATES_PER_USER} templates or check your template length.`,
          },
          400
        );
      }
      return jsonNoStore(
        { error: "Could not save your template right now." },
        500
      );
    }

    return jsonNoStore(
      { template: sanitizeTemplateRow(data as Record<string, unknown>) },
      201
    );
  } catch {
    return jsonNoStore(
      { error: "Could not save your template right now." },
      500
    );
  }
}
