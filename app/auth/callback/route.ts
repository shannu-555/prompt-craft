import { NextRequest, NextResponse } from "next/server";
import { sanitizeRedirectPath, sanitizeUserType } from "@/lib/auth/redirect";
import { createSupabaseServerClient } from "@/lib/db/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"));
  const safeUserType = sanitizeUserType(searchParams.get("user_type"));

  if (!code) {
    return NextResponse.redirect(new URL("/?auth_error=1", origin));
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      return NextResponse.redirect(new URL("/?auth_error=1", origin));
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.redirect(new URL("/?auth_error=1", origin));
    }

    // Create a profile row on first sign-in without overwriting existing preferences.
    const { error: profileError } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        user_type: safeUserType,
      },
      {
        onConflict: "id",
        ignoreDuplicates: true,
      }
    );

    if (profileError) {
      console.warn(
        `auth/callback profile upsert skipped code=${profileError.code ?? "unknown"}`
      );
    }

    return NextResponse.redirect(new URL(safeNext, origin));
  } catch {
    return NextResponse.redirect(new URL("/?auth_error=1", origin));
  }
}
