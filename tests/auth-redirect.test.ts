import { describe, expect, it } from "vitest";
import { sanitizeRedirectPath, sanitizeUserType } from "@/lib/auth/redirect";

describe("sanitizeRedirectPath", () => {
  it("allows safe internal relative paths", () => {
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/?step=results")).toBe("/?step=results");
    expect(sanitizeRedirectPath("  /?step=questions#top  ")).toBe(
      "/?step=questions#top"
    );
  });

  it("blocks protocol-relative, backslash, external, and javascript URLs", () => {
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("http://evil.com/path")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("/%2f/evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/%5cevil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\tevil.com")).toBe("/");
    expect(sanitizeRedirectPath("/auth/callback")).toBe("/");
    expect(sanitizeRedirectPath(`/${"a".repeat(511)}`)).toBe(
      `/${"a".repeat(511)}`
    );
    expect(sanitizeRedirectPath(`/${"a".repeat(512)}`)).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });
});

describe("sanitizeUserType", () => {
  it("allows only student or professional and defaults untrusted values to student", () => {
    expect(sanitizeUserType("professional")).toBe("professional");
    expect(sanitizeUserType("student")).toBe("student");
    expect(sanitizeUserType("admin")).toBe("student");
    expect(sanitizeUserType("PROFESSIONAL")).toBe("student");
    expect(sanitizeUserType("")).toBe("student");
    expect(sanitizeUserType(null)).toBe("student");
  });
});
