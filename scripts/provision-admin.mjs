#!/usr/bin/env node
// Manual administrator provisioning. There is NO public admin registration; this is the only way to create an admin.
//   SUPABASE_SERVICE_KEY=... NEXT_PUBLIC_SUPABASE_URL=... node scripts/provision-admin.mjs --email staff@yourdomain --role admin --label "Jane (support)"
//   roles: super_admin | admin | moderator | support.   --rotate-password  issues a new password for an existing admin.
// Use a DEDICATED staff identity (not a personal reader/creator account). The password is printed once; store it in a password manager.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? true : all[i + 1]]] : a), []));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) { console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_KEY are required."); process.exit(1); }
const email = String(args.email ?? "").trim().toLowerCase(), role = String(args.role ?? "");
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error("--email is required."); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const password = randomBytes(24).toString("base64url");

if (args["rotate-password"]) {
  const { data: list, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const u = list?.users?.find((x) => x.email?.toLowerCase() === email);
  if (error || !u) { console.error("No such user."); process.exit(1); }
  const { data: a } = await sb.from("admin_users").select("user_id").eq("user_id", u.id).maybeSingle();
  if (!a) { console.error("That user is not an admin."); process.exit(1); }
  const { error: e2 } = await sb.auth.admin.updateUserById(u.id, { password });
  if (e2) { console.error(e2.message); process.exit(1); }
  await sb.from("admin_users").update({ sessions_valid_after: new Date().toISOString() }).eq("user_id", u.id);
  await sb.from("admin_audit_log").insert({ action: "admin_password_rotated", target_type: "admin", target_id: u.id, detail: { via: "cli" } });
  console.log(`New password for ${email}: ${password}`); process.exit(0);
}

if (!["super_admin", "admin", "moderator", "support"].includes(role)) { console.error("--role must be super_admin, admin, moderator or support."); process.exit(1); }
const { data, error } = await sb.auth.admin.createUser({
  email, password, email_confirm: true,
  user_metadata: { username: `staff_${randomBytes(4).toString("hex")}`, date_of_birth: "1990-01-01" },   // placeholder: staff identities are hidden from public profiles
});
if (error || !data?.user) { console.error(`Could not create the user (${error?.message ?? "unknown"}). If the email already exists, use a new dedicated staff email.`); process.exit(1); }
const { error: e2 } = await sb.rpc("admin_provision", { p_user: data.user.id, p_role: role, p_label: typeof args.label === "string" ? args.label : null, p_by: null });
if (e2) { await sb.auth.admin.deleteUser(data.user.id); console.error(`Provisioning failed, user removed: ${e2.message}`); process.exit(1); }
console.log(`Created ${role} ${email}\nPassword (shown once): ${password}\nNext: sign in at https://${process.env.ADMIN_HOST ?? "<ADMIN_HOST>"}/login, enrol an authenticator, accept the staff policy.`);
