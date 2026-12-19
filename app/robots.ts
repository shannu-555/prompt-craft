import type { MetadataRoute } from "next";

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      // Fall back to localhost when NEXT_PUBLIC_SITE_URL is malformed.
    }
  }
  return "http://localhost:3000";
}

export default function robots(): MetadataRoute.Robots {
  const siteUrl = resolveSiteUrl();

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/privacy", "/terms", "/contact"],
      disallow: ["/api", "/auth", "/library"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
