import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CONSENT_COOKIE, consentCookieValue, isConsentExemptApi, isGatedPath } from "@/lib/legal";
import { PORTAL_HEADER, clientIpFrom, ipAllowed, routeForHost } from "@/lib/portal/host";
import { portalCookieOptions } from "@/lib/portal/cookie";
import { MIDDLEWARE_FETCH_TIMEOUT_MS, envTimeout, timeoutFetch } from "@/lib/supabase/timeout-fetch";

const mwFetch = () => timeoutFetch(envTimeout(MIDDLEWARE_FETCH_TIMEOUT_MS));   // a hung Supabase must not freeze every request

type CookieToSet = { name: string; value: string; options: CookieOptions };

const notFound = () => new NextResponse("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
const forward = (req: NextRequest) => { const h = new Headers(req.headers); h.delete(PORTAL_HEADER); return { request: { headers: h } }; };   // clients can never spoof the portal marker

/** Admin host: separate session cookie, no-store, framing/indexing blocked. Authorisation itself happens in requirePortal() and the database. */
async function portalMiddleware(req: NextRequest, rewriteTo: string) {
  if (!ipAllowed(clientIpFrom(req.headers), process.env.ADMIN_ALLOWED_IPS)) return notFound();
  const h = new Headers(req.headers); h.set(PORTAL_HEADER, "1");
  const target = new URL(rewriteTo + req.nextUrl.search, req.url);
  let res = NextResponse.rewrite(target, { request: { headers: h } });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: portalCookieOptions(),
    global: { fetch: mwFetch() },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: CookieToSet[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        const h2 = new Headers(req.headers); h2.set(PORTAL_HEADER, "1");
        res = NextResponse.rewrite(target, { request: { headers: h2 } });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  await sb.auth.getUser();                          // refreshes the admin session cookie
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.headers.set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  return res;
}

// Refreshes the session and keeps /studio behind login. Role checks happen in RLS and server code.
export async function middleware(req: NextRequest) {
  const route = routeForHost({ host: req.headers.get("host"), adminHost: process.env.ADMIN_HOST, pathname: req.nextUrl.pathname, isProd: process.env.NODE_ENV === "production" });
  if (route.kind === "notfound") return notFound();
  if (route.kind === "portal") return portalMiddleware(req, route.rewriteTo);
  let res = NextResponse.next(forward(req));
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { fetch: mwFetch() },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (cookiesToSet: CookieToSet[]) => {
        cookiesToSet.forEach(({ name, value }: CookieToSet) => req.cookies.set(name, value));
        res = NextResponse.next(forward(req));
        cookiesToSet.forEach(({ name, value, options }: CookieToSet) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user && ["/studio", "/library", "/notifications", "/settings"].some((prefix) => req.nextUrl.pathname.startsWith(prefix))) {
    return NextResponse.redirect(new URL("/login?next=" + encodeURIComponent(req.nextUrl.pathname), req.url));
  }
  // API routes are checked against the database on every request: this cookie is only a page-cache hint and
  // cannot be forged to authorize API mutations. A failed API check fails closed; page checks remain fail-open
  // so an unavailable consent migration cannot lock users out of their account.
  const isApi = req.nextUrl.pathname.startsWith("/api/");
  const checkConsent = user && !isConsentExemptApi(req.nextUrl.pathname) &&
    (isApi || (isGatedPath(req.nextUrl.pathname) && req.cookies.get(CONSENT_COOKIE)?.value !== consentCookieValue(user.id)));
  if (checkConsent) {
    const { data, error } = await sb.rpc("my_pending_policies");
    if (error) {
      console.error("consent check failed", error.message);
      if (isApi) return NextResponse.json({ error: "Policy acceptance status is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    } else if ((data?.length ?? 0) > 0) {
      if (isApi) return NextResponse.json({ error: "policy_acceptance_required", pending: data }, { status: 428, headers: { "Cache-Control": "no-store" } });
      const to = new URL("/welcome", req.url);
      to.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.redirect(to);
    } else {
      res.cookies.set(CONSENT_COOKIE, consentCookieValue(user.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3600 });
    }
  }
  return res;
}
export const config = { matcher: ["/((?!_next|favicon.ico|api/public|api/live).*)"] };
