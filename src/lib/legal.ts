import { TERMS_VERSION } from "@/lib/terms";

/** Policy versions currently published. MUST equal the latest rows in legal_policy_versions (migration 0031+). */
export const GENERAL_POLICY_VERSIONS = { terms: "2026-12-14.1", privacy: "2026-12-14.1", guidelines: "2026-12-14.1" } as const;
/** Creator publishing terms keep their existing constant; the DB row for it is seeded in 0031. */
export const CREATOR_TERMS_VERSION = TERMS_VERSION;

export type PolicyKind = "terms" | "privacy" | "guidelines" | "creator_terms";
export type PendingPolicy = { kind: PolicyKind; version: string };

export const POLICY_DOCS: Record<PolicyKind, { title: string; href: string; summary: string }> = {
  terms: { title: "Terms & Conditions", href: "/terms", summary: "The rules for using M2M." },
  privacy: { title: "Privacy Policy", href: "/privacy", summary: "What data we collect and how it is used." },
  guidelines: { title: "Community & Content Guidelines", href: "/guidelines", summary: "What can be posted and how to behave." },
  creator_terms: { title: "Creator Publishing Terms", href: "/terms#publishing", summary: "Extra terms for publishing on M2M." },
};

export const isPolicyKind = (v: unknown): v is PolicyKind => typeof v === "string" && v in POLICY_DOCS;

/** Cheap fingerprint of the published versions, used only to know when the cached "already accepted" cookie is stale. */
export const consentTag = (): string =>
  `${GENERAL_POLICY_VERSIONS.terms}.${GENERAL_POLICY_VERSIONS.privacy}.${GENERAL_POLICY_VERSIONS.guidelines}.${CREATOR_TERMS_VERSION}`;

export const CONSENT_COOKIE = "m2m_consent";
export const consentCookieValue = (userId: string) => `${userId}.${consentTag()}`;

/**
 * Paths a signed-in user can reach WITHOUT having accepted: the gate itself, the documents they are asked to accept,
 * sign-in/out, and static/API plumbing. Everything else is gated.
 */
const OPEN_PREFIXES = ["/welcome", "/terms", "/privacy", "/guidelines", "/login", "/auth", "/api", "/_next", "/favicon.ico"];
export function isGatedPath(pathname: string): boolean {
  return !OPEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/") || (p === "/api" && pathname.startsWith("/api")));
}

/** APIs that must stay reachable to display/record required policy acknowledgements or diagnose readiness. */
export function isConsentExemptApi(pathname: string): boolean {
  return ["/api/health", "/api/live", "/api/age"].includes(pathname);
}
