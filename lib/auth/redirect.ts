import type { UserType } from "@/lib/domains";

const MAX_REDIRECT_PATH_LENGTH = 512;

/**
 * Validates that a redirect target stays strictly on this site (relative path).
 * Any protocol-relative, backslash, control-character, oversized, or external URL falls back to "/".
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined
): string {
  if (typeof rawPath !== "string") {
    return "/";
  }

  const trimmed = rawPath.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_REDIRECT_PATH_LENGTH) {
    return "/";
  }
  if (!trimmed.startsWith("/")) {
    return "/";
  }

  if (trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }

  // Reject ASCII control characters (tabs, newlines, null bytes, etc.).
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return "/";
  }

  // Also reject encoded slashes/backslashes right at the start of the path (e.g. /%2f/evil.com or /%5cevil.com).
  try {
    const decodedPrefix = decodeURIComponent(trimmed.slice(0, 16));
    if (decodedPrefix.startsWith("//") || decodedPrefix.includes("\\")) {
      return "/";
    }
  } catch {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, "https://promptcraft.local");
    if (parsed.origin !== "https://promptcraft.local") {
      return "/";
    }
    if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
      return "/";
    }
    if (parsed.pathname === "/auth/callback") {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

export function sanitizeUserType(raw: string | null | undefined): UserType {
  return raw === "professional" ? "professional" : "student";
}
