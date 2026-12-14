import { createClient } from "@supabase/supabase-js";

/**
 * Re-authentication for sensitive actions: checks the CURRENT password with a throw-away, non-persistent client.
 * The temporary session it creates is ended with scope "local": the default scope is "global" and would sign the user out everywhere.
 */
export async function verifyPassword(email: string | undefined | null, password: string): Promise<boolean> {
  if (!email || !password || password.length > 200) return false;
  try {
    const tmp = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await tmp.auth.signInWithPassword({ email, password });
    if (error || !data.session) return false;
    // Ends only the throw-away session. If this fails the session simply expires; it never reaches the user's real sessions.
    await tmp.auth.signOut({ scope: "local" }).catch(() => {});
    return true;
  } catch { return false; }   // network/Auth outage: treated as "not verified", never an unhandled 500 inside a server action
}
