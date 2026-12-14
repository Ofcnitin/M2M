/** Role-based permissions for the admin portal. MUST mirror admin_role_perms() in migration 0035 (a unit test checks the mapping). */
export const PORTAL_ROLES = ["super_admin", "admin", "moderator", "support"] as const;
export type PortalRole = (typeof PORTAL_ROLES)[number];

export const ROLE_PERMS: Record<PortalRole, readonly string[]> = {
  super_admin: ["*"],
  admin: ["portal.access", "support.read", "support.reply", "moderation.review", "moderation.act", "copyright.decide", "content.rating", "orphans.approve", "users.view", "users.suspend", "users.dob_correct", "audit.read"],
  moderator: ["portal.access", "moderation.review", "moderation.act", "copyright.decide", "content.rating", "users.view"],
  support: ["portal.access", "support.read", "support.reply", "users.view"],
};

export const isPortalRole = (v: unknown): v is PortalRole => typeof v === "string" && (PORTAL_ROLES as readonly string[]).includes(v);
export const roleHas = (role: unknown, perm: string): boolean => isPortalRole(role) && (ROLE_PERMS[role].includes("*") || ROLE_PERMS[role].includes(perm));

/** Staff handling policy shown once per version (separate from the public legal consent flow). */
export const ADMIN_POLICY_VERSION = "2026-12-v1";
export const ADMIN_POLICY_POINTS = [
  "I will only access user data, tickets, reports and media that I need for the task in front of me.",
  "I will not copy, share or export personal data, support attachments or private media outside M2M systems.",
  "I understand every action I take in the portal is recorded in an audit log that I cannot edit.",
  "I will protect my admin credentials and authenticator, never share them, and report loss or compromise immediately.",
  "I will follow the Community Guidelines, the age policy and the copyright process when I act on content.",
] as const;
