#!/usr/bin/env node
// LAST-RESORT recovery when NO super admin can sign in. Normally another super admin uses Admins -> "Reset two-factor".
//   SUPABASE_SERVICE_KEY=... NEXT_PUBLIC_SUPABASE_URL=... node scripts/admin-reset-mfa.mjs --email staff@yourdomain --confirm
// Removes every TOTP factor of that admin, revokes all their sessions and writes an audit row. They must enrol again.
import { createClient } from "@supabase/supabase-js";
const argv = process.argv.slice(2); const email = (argv[argv.indexOf("--email") + 1] ?? "").toLowerCase();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key || !email || !argv.includes("--confirm")) { console.error("Usage: --email <admin email> --confirm (needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_KEY)"); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: list } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
const u = list?.users?.find((x) => x.email?.toLowerCase() === email);
if (!u) { console.error("No such user."); process.exit(1); }
const { data: a } = await sb.from("admin_users").select("user_id").eq("user_id", u.id).maybeSingle();
if (!a) { console.error("That user is not an admin."); process.exit(1); }
const { data: fs } = await sb.auth.admin.mfa.listFactors({ userId: u.id });
for (const f of fs?.factors ?? []) await sb.auth.admin.mfa.deleteFactor({ id: f.id, userId: u.id });
await sb.from("admin_users").update({ sessions_valid_after: new Date().toISOString() }).eq("user_id", u.id);
await sb.from("admin_audit_log").insert({ action: "admin_mfa_reset", target_type: "admin", target_id: u.id, detail: { via: "cli", factors: fs?.factors?.length ?? 0 } });
console.log(`Removed ${fs?.factors?.length ?? 0} factor(s) for ${email}; sessions revoked. They must enrol a new authenticator at next sign-in.`);
