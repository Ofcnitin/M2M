/** Host-based routing for the separate admin portal. Pure, so it is unit-tested; used by src/middleware.ts. */
export type PortalRoute = { kind: "main" } | { kind: "notfound" } | { kind: "portal"; rewriteTo: string };
export const PORTAL_HEADER = "x-m2m-portal";

export const normalizeHost = (h: string | null | undefined): string => String(h ?? "").toLowerCase().trim().replace(/:\d+$/, "").replace(/\.$/, "");

export function routeForHost(o: { host: string | null | undefined; adminHost?: string | null; pathname: string; isProd: boolean }): PortalRoute {
  const host = normalizeHost(o.host);
  const admin = normalizeHost(o.adminHost);
  const p = o.pathname;
  const isPortalPath = p === "/portal" || p.startsWith("/portal/");
  const isLegacyAdmin = p === "/admin" || p.startsWith("/admin/");
  if (admin) {
    if (host === admin) {
      // On the admin host the internal /portal namespace and every public API are unreachable.
      if (isPortalPath || isLegacyAdmin || p === "/api" || p.startsWith("/api/")) return { kind: "notfound" };
      return { kind: "portal", rewriteTo: p === "/" ? "/portal" : `/portal${p}` };
    }
    if (isPortalPath || isLegacyAdmin) return { kind: "notfound" };      // never reachable through the public host
    return { kind: "main" };
  }
  // No ADMIN_HOST configured: production fails closed; development exposes /portal directly on localhost.
  if (isLegacyAdmin) return { kind: "notfound" };
  if (isPortalPath) return o.isProd ? { kind: "notfound" } : { kind: "portal", rewriteTo: p };
  return { kind: "main" };
}

/** Browser-visible path for a portal page (with the /portal prefix only in the no-ADMIN_HOST development fallback). */
export function portalPath(path: string, adminHostConfigured: boolean): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (adminHostConfigured) return p;
  return p === "/" ? "/portal" : `/portal${p}`;
}

/** Optional IP allowlist (ADMIN_ALLOWED_IPS, comma separated). Empty/unset = no IP restriction. */
export function ipAllowed(ip: string | null | undefined, allowlist: string | null | undefined): boolean {
  const list = String(allowlist ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length) return true;
  return !!ip && list.includes(ip.trim());
}

export function clientIpFrom(h: { get(name: string): string | null }): string {
  const cf = h.get("cf-connecting-ip"); if (cf) return cf.trim().slice(0, 64);
  const xff = h.get("x-forwarded-for"); if (xff) return xff.split(",")[0].trim().slice(0, 64);
  return (h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
}
