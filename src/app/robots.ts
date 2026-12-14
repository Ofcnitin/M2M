import type { MetadataRoute } from "next";

const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/studio", "/settings", "/notifications", "/library", "/auth/"] }],
    ...(site ? { sitemap: `${site}/sitemap.xml` } : {}),
  };
}
