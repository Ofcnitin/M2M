import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { portalSupabase } from "./supabase";
import { decideAccess, type Access } from "./session";
import { clientIpFrom, ipAllowed, portalPath } from "./host";
import { roleHas, type PortalRole } from "./perms";

export const href = (path: string) => portalPath(path, !!process.env.ADMIN_HOST);

export type PortalCtx = { sb: ReturnType<typeof portalSupabase>; userId: string; role: PortalRole; access: Access };

async function load() {
  const h = await headers();
  if (!ipAllowed(clientIpFrom(h), process.env.ADMIN_ALLOWED_IPS)) notFound();
  const sb = portalSupabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, state: null, aal: null as string | null, hasFactor: false };
  const [{ data: state }, { data: aal }, { data: factors }] = await Promise.all([
    sb.rpc("admin_session_state"), sb.auth.mfa.getAuthenticatorAssuranceLevel(), sb.auth.mfa.listFactors(),
  ]);
  return { sb, user, state: (state ?? null) as Record<string, any> | null, aal: aal?.currentLevel ?? null, hasFactor: !!factors?.totp?.some((f) => f.status === "verified") };
}

/** Where a visitor with this session should be, or null when fully authorised. */
async function gate() {
  const c = await load();
  const access = decideAccess({ user: c.user, state: c.state as never, aal: c.aal, hasVerifiedFactor: c.hasFactor });
  return { ...c, access };
}

const STEP: Record<string, string> = { login: "/login", enroll: "/mfa/enroll", verify: "/mfa/verify", policy: "/policy" };

/** Every portal page and server action starts here. Fails closed: anything short of login + MFA + policy ack + permission is refused. */
export async function requirePortal(perm?: string): Promise<PortalCtx> {
  const g = await gate();
  if (g.access === "denied" || g.access === "expired") { await g.sb.auth.signOut(); redirect(`${href("/login")}?error=${g.access}`); }
  if (g.access !== "ok") redirect(href(STEP[g.access]));
  const role = g.state!.role as PortalRole;
  if (perm) {
    const { data: ok } = await g.sb.rpc("admin_has", { p_perm: perm });          // the database is the authority; the TS check only hides UI
    if (ok !== true || !roleHas(role, perm)) notFound();
  }
  return { sb: g.sb, userId: g.user!.id, role, access: "ok" };
}

/** For the login / MFA / policy steps: requires an existing admin identity but not (yet) a full session. */
export async function requirePortalStep(step: "enroll" | "verify" | "policy") {
  const g = await gate();
  if (g.access === "denied" || g.access === "expired") { await g.sb.auth.signOut(); redirect(`${href("/login")}?error=${g.access}`); }
  if (g.access === "login") redirect(href("/login"));
  if (g.access !== step) redirect(g.access === "ok" ? href("/") : href(STEP[g.access]));
  return g;
}

export async function portalAudit(sb: ReturnType<typeof portalSupabase>, action: string, targetType?: string, targetId?: string, detail: Record<string, unknown> = {}) {
  const h = await headers();
  const { error } = await sb.rpc("admin_log", { p_action: action, p_target_type: targetType ?? null, p_target_id: targetId ?? null, p_detail: detail, p_ip: clientIpFrom(h), p_ua: h.get("user-agent") ?? null });
  if (error) console.error("admin audit write failed", action, error.message);   // the action already happened; never swallow silently
}
