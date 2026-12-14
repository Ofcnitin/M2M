import type { MetadataRoute } from "next";

// Static public pages only. Series URLs are deliberately not listed: listing them needs a
// mature-content-safe query, which has not been written or tested.
const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
const PATHS = ["/", "/discover", "/terms", "/privacy", "/guidelines", "/copyright"];

export default function sitemap(): MetadataRoute.Sitemap {
  if (!site) return [];
  return PATHS.map((p) => ({ url: `${site}${p}` }));
}
