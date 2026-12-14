"use server";
import { createHash } from "crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { portalSupabase, serviceSupabase } from "@/lib/portal/supabase";
import { clientIpFrom, ipAllowed } from "@/lib/portal/host";
import { GENERIC_LOGIN_ERROR } from "@/lib/portal/session";
import { href } from "@/lib/portal/auth";

export type LoginState = { error?: string };

/** Email + password step. Lockout is enforced in the database (service role); all failures return the same message (no account enumeration). */
export async function loginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const h = await headers(); const ip = clientIpFrom(h);
  if (!ipAllowed(ip, process.env.ADMIN_ALLOWED_IPS)) return { error: GENERIC_LOGIN_ERROR };
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 254); const password = String(fd.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { error: GENERIC_LOGIN_ERROR };
  const svc = serviceSupabase();
  if (!svc) return { error: "The admin portal is not configured." };                    // fail closed without the lockout store
  const key = createHash("sha256").update(email).digest("hex");
  const { data: allowed } = await svc.rpc("admin_login_allowed", { p_key_hash: key, p_ip: ip });
  if (allowed !== true) return { error: "Too many failed attempts. Try again in 15 minutes." };
  const sb = portalSupabase();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) { await svc.rpc("admin_login_record", { p_key_hash: key, p_ip: ip, p_ok: false }); return { error: GENERIC_LOGIN_ERROR }; }
  const { data: st } = await sb.rpc("admin_session_state");
  if (!st || (st as { status?: string }).status !== "active") {                          // a valid public account is not an admin
    await sb.auth.signOut(); await svc.rpc("admin_login_record", { p_key_hash: key, p_ip: ip, p_ok: false }); return { error: GENERIC_LOGIN_ERROR };
  }
  await svc.rpc("admin_login_record", { p_key_hash: key, p_ip: ip, p_ok: true });
  await sb.rpc("admin_touch_login");
  await sb.rpc("admin_log", { p_action: "login_password_ok", p_ip: ip, p_ua: h.get("user-agent") });
  redirect(href("/"));
}
