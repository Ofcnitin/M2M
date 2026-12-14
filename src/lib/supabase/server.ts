import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SERVER_FETCH_TIMEOUT_MS, envTimeout, timeoutFetch } from "./timeout-fetch";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Kept synchronous for call sites: Next.js 15 made cookies() async, so the cookie
// adapter resolves it lazily (inside the async getAll/setAll hooks) instead.
export function supabaseServer() {
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { fetch: timeoutFetch(envTimeout(SERVER_FETCH_TIMEOUT_MS)) },
    cookies: {
      getAll: async () => (await cookies()).getAll(),
      setAll: async (cookiesToSet: CookieToSet[]) => {
        try {
          const store = await cookies();
          cookiesToSet.forEach(({ name, value, options }: CookieToSet) => store.set(name, value, options));
        } catch { /* Server Components cannot set cookies; middleware refreshes the session. */ }
      },
    },
  });
}
