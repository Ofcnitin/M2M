import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

type CookieToSet = { name: string; value: string; options: CookieOptions };
import { portalCookieOptions } from "./cookie";
// Separate admin session: its own cookie name (see cookie.ts), SameSite=Strict, Secure in production, 12 h max.

export function portalSupabase() {
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: portalCookieOptions(),
    cookies: {
      getAll: async () => (await cookies()).getAll(),
      setAll: async (list: CookieToSet[]) => {
        try { const store = await cookies(); list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* Server Components cannot set cookies; middleware refreshes the session. */ }
      },
    },
  });
}

/** Service-role client: server only, used for login lockout bookkeeping and MFA recovery. Never import from client code. */
export function serviceSupabase() {
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
