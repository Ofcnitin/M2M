"use server";
import { createHash } from "crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { portalSupabase, serviceSupabase } from "@/lib/portal/supabase";
import { portalAudit, href, requirePortalStep } from "@/lib/portal/auth";
import { clientIpFrom } from "@/lib/portal/host";
import { isTotpCode } from "@/lib/portal/session";

export type EnrollStart = { error?: string; factorId?: string; qr?: string; secret?: string };
export type CodeState = { error?: string };

/** Starts TOTP enrolment. Only allowed while the account has NO verified factor, so a stolen password can never add a second factor. */
export async function startEnroll(): Promise<EnrollStart> {
  const g = await requirePortalStep("enroll");
  const { data: list } = await g.sb.auth.mfa.listFactors();
  for (const f of list?.totp ?? []) if (f.status !== "verified") await g.sb.auth.mfa.unenroll({ factorId: f.id });   // drop abandoned attempts
  const { data, error } = await g.sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "M2M Admin" });
  if (error || !data) return { error: "Could not start enrolment. Try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function finishEnroll(_p: CodeState, fd: FormData): Promise<CodeState> {
  const g = await requirePortalStep("enroll");
  const code = String(fd.get("code") ?? "").trim(); const factorId = String(fd.get("factorId") ?? "");
  if (!isTotpCode(code) || !/^[0-9a-f-]{36}$/i.test(factorId)) return { error: "Enter the 6-digit code from your authenticator app." };
  const { data: ch, error: e1 } = await g.sb.auth.mfa.challenge({ factorId });
  if (e1 || !ch) return { error: "Could not verify. Start again." };
  const { error: e2 } = await g.sb.auth.mfa.verify({ factorId, challengeId: ch.id, code });
  if (e2) return { error: "That code is not valid. Check your device clock and try again." };
  await portalAudit(g.sb, "mfa_enrolled", "admin", g.user!.id);
  redirect(href("/"));
}

/** Second step on every sign-in. Failures are counted per admin (5 per 15 minutes) in the database. */
export async function verifyLogin(_p: CodeState, fd: FormData): Promise<CodeState> {
  const g = await requirePortalStep("verify");
  const code = String(fd.get("code") ?? "").trim();
  if (!isTotpCode(code)) return { error: "Enter the 6-digit code from your authenticator app." };
  const svc = serviceSupabase(); if (!svc) return { error: "The admin portal is not configured." };
  const ip = clientIpFrom(await headers()); const key = createHash("sha256").update(`mfa:${g.user!.id}`).digest("hex");
  const { data: allowed } = await svc.rpc("admin_login_allowed", { p_key_hash: key, p_ip: ip });
  if (allowed !== true) return { error: "Too many failed codes. Try again in 15 minutes." };
  const factor = (await g.sb.auth.mfa.listFactors()).data?.totp?.find((f) => f.status === "verified");
  if (!factor) redirect(href("/mfa/enroll"));
  const { data: ch } = await g.sb.auth.mfa.challenge({ factorId: factor!.id });
  const { error } = ch ? await g.sb.auth.mfa.verify({ factorId: factor!.id, challengeId: ch.id, code }) : { error: new Error("challenge") };
  if (error) { await svc.rpc("admin_login_record", { p_key_hash: key, p_ip: ip, p_ok: false }); return { error: "That code is not valid." }; }
  await svc.rpc("admin_login_record", { p_key_hash: key, p_ip: ip, p_ok: true });
  await portalAudit(g.sb, "mfa_verified", "admin", g.user!.id);
  redirect(href("/"));
}

export async function acknowledgePolicy(_p: CodeState, fd: FormData): Promise<CodeState> {
  const g = await requirePortalStep("policy");
  if (fd.get("agree") !== "on") return { error: "You must accept the staff policy to continue." };
  const { ADMIN_POLICY_VERSION } = await import("@/lib/portal/perms");
  const { error } = await g.sb.rpc("admin_ack_policy", { p_version: ADMIN_POLICY_VERSION });
  if (error) return { error: "Could not record your acknowledgement." };
  redirect(href("/"));
}
