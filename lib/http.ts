import { NextRequest, NextResponse } from "next/server";

export function jsonNoStore(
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

function getAllowedHosts(request: NextRequest): Set<string> {
  const hosts = new Set<string>();

  const hostHeader = request.headers.get("host")?.trim().toLowerCase();
  if (hostHeader) {
    hosts.add(hostHeader);
  } else if (request.nextUrl.host) {
    hosts.add(request.nextUrl.host.toLowerCase());
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSiteUrl) {
    try {
      hosts.add(new URL(configuredSiteUrl).host.toLowerCase());
    } catch {
      // Ignore malformed NEXT_PUBLIC_SITE_URL.
    }
  }

  if (process.env.NODE_ENV !== "production" && hosts.size > 0) {
    // Allow localhost <-> 127.0.0.1 equivalence in local development only.
    for (const h of Array.from(hosts)) {
      if (h.startsWith("localhost:")) {
        hosts.add(`127.0.0.1:${h.slice("localhost:".length)}`);
      } else if (h.startsWith("127.0.0.1:")) {
        hosts.add(`localhost:${h.slice("127.0.0.1:".length)}`);
      } else if (h === "localhost") {
        hosts.add("127.0.0.1");
      } else if (h === "127.0.0.1") {
        hosts.add("localhost");
      }
    }
  }

  return hosts;
}

export function isAllowedOrigin(request: NextRequest): boolean {
  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const allowedHosts = getAllowedHosts(request);
  if (allowedHosts.size === 0) {
    return false;
  }

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer")?.trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return allowedHosts.has(refererHost);
    } catch {
      return false;
    }
  }

  // Fail closed when Origin and Referer are both missing unless Sec-Fetch-Site proves same-origin.
  return secFetchSite === "same-origin";
}

export async function readBoundedText(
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
