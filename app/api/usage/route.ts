import { NextRequest } from "next/server";
import { jsonNoStore } from "@/lib/http";
import {
  attachGuestCookieIfNeeded,
  getUsageSummary,
  resolveUsageIdentity,
} from "@/lib/usage";

export async function GET(request: NextRequest) {
  try {
    const identity = await resolveUsageIdentity(request);
    const summary = await getUsageSummary(identity);
    const resp = jsonNoStore(summary, 200);
    attachGuestCookieIfNeeded(resp, identity);
    return resp;
  } catch {
    return jsonNoStore(
      { error: "Could not load daily usage right now." },
      500
    );
  }
}
