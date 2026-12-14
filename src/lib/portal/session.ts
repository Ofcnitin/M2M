import { ADMIN_POLICY_VERSION } from "./perms";

/** Decides what an admin-portal visitor may do next. Pure and exhaustively unit-tested; used by requirePortal(). */
export type AccessInput = {
  user: { last_sign_in_at?: string | null } | null;
  state: { status?: string; suspended?: boolean; policy_ack_version?: string | null; sessions_valid_after?: string | null } | null;
  aal: string | null | undefined;
  hasVerifiedFactor: boolean;
  now?: number;
  maxSessionMs?: number;
};
export type Access = "login" | "denied" | "expired" | "enroll" | "verify" | "policy" | "ok";
export const MAX_SESSION_MS = 12 * 60 * 60 * 1000;

export function decideAccess(i: AccessInput): Access {
  if (!i.user) return "login";
  if (!i.state || i.state.status !== "active" || i.state.suspended) return "denied";
  const now = i.now ?? Date.now();
  const signedIn = i.user.last_sign_in_at ? Date.parse(i.user.last_sign_in_at) : NaN;
  const validAfter = i.state.sessions_valid_after ? Date.parse(i.state.sessions_valid_after) : 0;
  if (!Number.isFinite(signedIn) || now - signedIn > (i.maxSessionMs ?? MAX_SESSION_MS) || signedIn < validAfter) return "expired";
  if (i.aal !== "aal2") return i.hasVerifiedFactor ? "verify" : "enroll";
  if (i.state.policy_ack_version !== ADMIN_POLICY_VERSION) return "policy";
  return "ok";
}

export const isTotpCode = (v: unknown): v is string => typeof v === "string" && /^\d{6}$/.test(v.trim());
export const GENERIC_LOGIN_ERROR = "Invalid credentials, or this account cannot use the admin portal.";
