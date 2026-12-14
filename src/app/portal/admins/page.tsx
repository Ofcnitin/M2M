import { revalidatePath } from "next/cache";
import { PortalShell } from "@/components/portal/PortalShell";
import { portalAudit, requirePortal } from "@/lib/portal/auth";
import { serviceSupabase } from "@/lib/portal/supabase";
import { PORTAL_ROLES, isPortalRole } from "@/lib/portal/perms";

export const metadata = { title: "Admins" };
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;

async function manage(fd: FormData) {
  "use server";
  const { sb } = await requirePortal("admins.manage");
  const user = String(fd.get("user")), act = String(fd.get("act")), role = String(fd.get("role") ?? "");
  if (!UUID.test(user)) throw new Error("invalid user");
  const { error } = await sb.rpc("admin_manage", { p_user: user, p_action: act, p_role: isPortalRole(role) ? role : null });   // enforces no self-change and the last-super-admin rule, and logs itself
  if (error) throw new Error(error.message);
  revalidatePath("/portal/admins");
}

/** Recovery for a lost authenticator: removes the admin's TOTP factors (service role) and revokes every existing session. They must enrol again. */
async function resetMfa(fd: FormData) {
  "use server";
  const { sb, userId } = await requirePortal("admins.manage");
  const user = String(fd.get("user"));
  if (!UUID.test(user) || user === userId) throw new Error("not allowed");               // nobody resets their own MFA; another super admin must do it
  const svc = serviceSupabase(); if (!svc) throw new Error("service key not configured");
  const { data: fs, error } = await svc.auth.admin.mfa.listFactors({ userId: user });
  if (error) throw new Error("could not list factors");
  for (const f of fs?.factors ?? []) await svc.auth.admin.mfa.deleteFactor({ id: f.id, userId: user });
  const { error: e2 } = await sb.rpc("admin_manage", { p_user: user, p_action: "revoke_sessions" });
  if (e2) throw new Error(e2.message);
  await portalAudit(sb, "admin_mfa_reset", "admin", user, { factors: fs?.factors?.length ?? 0 });
  revalidatePath("/portal/admins");
}

export default async function Page() {
  const { sb, role, userId } = await requirePortal("admins.manage");
  const { data } = await sb.rpc("admin_directory");
  const rows = (data ?? []) as any[];
  return (
    <PortalShell role={role}>
      <h1 className="mb-2 text-2xl font-bold">Admins</h1>
      <p className="mb-4 text-sm text-mute">Admin accounts are provisioned manually (scripts/provision-admin.mjs); there is no public registration. Changes here are audit-logged.</p>
      <ul className="space-y-3">{rows.map((a) => (
        <li key={a.user_id} className="neu space-y-2 p-4 text-sm">
          <p><b>{a.label || a.email}</b> · {a.role} · <span className={a.status === "active" ? "" : "text-red-500"}>{a.status}</span>{a.user_id === userId && " (you)"}</p>
          <p className="text-xs text-mute">{a.email} · last login {a.last_login_at ? new Date(a.last_login_at).toLocaleString() : "never"} · policy {a.policy_ack_at ? "accepted" : "pending"}</p>
          {a.user_id !== userId && (<div className="flex flex-wrap gap-2">
            <form action={manage} className="flex gap-2"><input type="hidden" name="user" value={a.user_id} /><input type="hidden" name="act" value={a.status === "active" ? "disable" : "enable"} /><button className="btn">{a.status === "active" ? "Disable" : "Enable"}</button></form>
            <form action={manage} className="flex gap-2"><input type="hidden" name="user" value={a.user_id} /><input type="hidden" name="act" value="set_role" />
              <select name="role" defaultValue={a.role} aria-label="Role" className="neu-in px-2 py-1">{PORTAL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select><button className="btn">Set role</button></form>
            <form action={manage}><input type="hidden" name="user" value={a.user_id} /><input type="hidden" name="act" value="revoke_sessions" /><button className="btn">Sign out everywhere</button></form>
            <form action={resetMfa}><input type="hidden" name="user" value={a.user_id} /><button className="btn">Reset two-factor</button></form></div>)}
        </li>))}</ul>
    </PortalShell>
  );
}
