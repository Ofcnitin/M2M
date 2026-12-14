import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { isVerdict, validateUsernameSyntax, verdictMessage } from "@/lib/username";

/** Signed-in availability check (rate limited so it cannot be used to enumerate accounts). */
export async function GET(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const rl = await rateLimitShared(sb, "username_check", rateLimitFromEnv("USERNAME_CHECK", { limit: 30, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many checks. Please wait." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  const syn = validateUsernameSyntax(new URL(req.url).searchParams.get("u"));
  if (!syn.ok) return NextResponse.json({ verdict: "invalid", message: syn.error });
  const { data, error } = await sb.rpc("username_availability", { p_username: syn.username, p_self: user.id });
  if (error || !isVerdict(data)) return NextResponse.json({ error: "Could not check right now." }, { status: 503 });
  return NextResponse.json({ verdict: data, message: verdictMessage(data), username: syn.username });
}
