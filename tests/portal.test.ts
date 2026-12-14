import test from "node:test";
import assert from "node:assert/strict";
import { clientIpFrom, ipAllowed, normalizeHost, portalPath, routeForHost } from "../src/lib/portal/host";
import { ADMIN_POLICY_VERSION, ROLE_PERMS, roleHas } from "../src/lib/portal/perms";
import { decideAccess, isTotpCode, MAX_SESSION_MS } from "../src/lib/portal/session";
import { readFileSync } from "node:fs";

const A = "admin.m2m.example";
test("host routing: admin host rewrites into /portal, public APIs and /portal are unreachable there", () => {
  assert.deepEqual(routeForHost({ host: A, adminHost: A, pathname: "/", isProd: true }), { kind: "portal", rewriteTo: "/portal" });
  assert.deepEqual(routeForHost({ host: `${A}:443`, adminHost: A, pathname: "/support/abc", isProd: true }), { kind: "portal", rewriteTo: "/portal/support/abc" });
  for (const p of ["/portal", "/portal/login", "/api/support/ai", "/api/uploads/sign", "/admin", "/admin/support"]) assert.equal(routeForHost({ host: A, adminHost: A, pathname: p, isProd: true }).kind, "notfound", p);
});
test("host routing: the public host never reaches the portal or the legacy /admin", () => {
  for (const p of ["/portal", "/portal/x", "/admin", "/admin/support/1"]) assert.equal(routeForHost({ host: "m2m.example", adminHost: A, pathname: p, isProd: true }).kind, "notfound", p);
  assert.equal(routeForHost({ host: "m2m.example", adminHost: A, pathname: "/discover", isProd: true }).kind, "main");
  assert.equal(routeForHost({ host: "ADMIN.M2M.EXAMPLE.", adminHost: A, pathname: "/", isProd: true }).kind, "portal");   // case + trailing dot
});
test("host routing: without ADMIN_HOST production fails closed, development exposes /portal on localhost", () => {
  assert.equal(routeForHost({ host: "m2m.example", adminHost: "", pathname: "/portal", isProd: true }).kind, "notfound");
  assert.equal(routeForHost({ host: "m2m.example", adminHost: undefined, pathname: "/admin", isProd: true }).kind, "notfound");
  assert.deepEqual(routeForHost({ host: "localhost:3000", adminHost: "", pathname: "/portal/audit", isProd: false }), { kind: "portal", rewriteTo: "/portal/audit" });
  assert.equal(routeForHost({ host: "localhost:3000", adminHost: "", pathname: "/", isProd: false }).kind, "main");
  assert.equal(normalizeHost(null), "");
});
test("portalPath adds /portal only in the dev fallback", () => {
  assert.equal(portalPath("/support", true), "/support"); assert.equal(portalPath("/", true), "/");
  assert.equal(portalPath("/support", false), "/portal/support"); assert.equal(portalPath("/", false), "/portal"); assert.equal(portalPath("login", false), "/portal/login");
});
test("ip allowlist and client ip extraction", () => {
  assert.equal(ipAllowed("1.2.3.4", ""), true); assert.equal(ipAllowed("1.2.3.4", "1.2.3.4, 5.6.7.8"), true);
  assert.equal(ipAllowed("9.9.9.9", "1.2.3.4"), false); assert.equal(ipAllowed(null, "1.2.3.4"), false);
  const h = (m: Record<string, string>) => ({ get: (k: string) => m[k] ?? null });
  assert.equal(clientIpFrom(h({ "cf-connecting-ip": "7.7.7.7", "x-forwarded-for": "1.1.1.1" })), "7.7.7.7");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" })), "2.2.2.2"); assert.equal(clientIpFrom(h({})), "unknown");
});
test("RBAC: roles get exactly the intended permissions", () => {
  assert.equal(roleHas("super_admin", "admins.manage"), true); assert.equal(roleHas("admin", "admins.manage"), false);
  assert.equal(roleHas("support", "support.reply"), true); assert.equal(roleHas("support", "moderation.act"), false); assert.equal(roleHas("support", "users.suspend"), false);
  assert.equal(roleHas("moderator", "support.read"), false); assert.equal(roleHas("moderator", "copyright.decide"), true); assert.equal(roleHas("moderator", "orphans.approve"), false);
  assert.equal(roleHas("admin", "audit.read"), true); assert.equal(roleHas("moderator", "audit.read"), false);
  assert.equal(roleHas("reader", "portal.access"), false); assert.equal(roleHas(undefined, "portal.access"), false);
});
test("RBAC: TypeScript mapping matches admin_role_perms() in migration 0035", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0035_admin_portal.sql", import.meta.url), "utf8");
  for (const [role, perms] of Object.entries(ROLE_PERMS)) {
    const m = new RegExp(`when '${role}' then array\\[([^\\]]*)\\]`).exec(sql); assert.ok(m, role);
    assert.deepEqual(m![1].split(",").map((s) => s.trim().replace(/'/g, "")), [...perms], role);
  }
});
test("access decision: every step of login -> MFA -> policy", () => {
  const now = Date.parse("2026-12-03T12:00:00Z"), fresh = "2026-12-03T10:00:00Z";
  const st = { status: "active", suspended: false, policy_ack_version: ADMIN_POLICY_VERSION, sessions_valid_after: "2026-12-01T00:00:00Z" };
  const base = { user: { last_sign_in_at: fresh }, state: st, aal: "aal2", hasVerifiedFactor: true, now };
  assert.equal(decideAccess({ ...base, user: null }), "login");
  assert.equal(decideAccess({ ...base, state: null }), "denied");
  assert.equal(decideAccess({ ...base, state: { ...st, status: "disabled" } }), "denied");
  assert.equal(decideAccess({ ...base, state: { ...st, suspended: true } }), "denied");
  assert.equal(decideAccess({ ...base, user: { last_sign_in_at: "2026-12-02T10:00:00Z" } }), "expired");                       // older than 12 h
  assert.equal(decideAccess({ ...base, state: { ...st, sessions_valid_after: "2026-12-03T11:00:00Z" } }), "expired");            // revoked after sign-in
  assert.equal(decideAccess({ ...base, user: { last_sign_in_at: null } }), "expired");
  assert.equal(decideAccess({ ...base, aal: "aal1", hasVerifiedFactor: false }), "enroll");
  assert.equal(decideAccess({ ...base, aal: "aal1" }), "verify");
  assert.equal(decideAccess({ ...base, aal: undefined }), "verify");
  assert.equal(decideAccess({ ...base, state: { ...st, policy_ack_version: "old" } }), "policy");
  assert.equal(decideAccess(base), "ok");
  assert.equal(MAX_SESSION_MS, 43_200_000);
});
test("a password-only session can never reach 'ok' (MFA is mandatory)", () => {
  const st = { status: "active", suspended: false, policy_ack_version: ADMIN_POLICY_VERSION, sessions_valid_after: "2020-01-01T00:00:00Z" };
  for (const hasVerifiedFactor of [true, false]) assert.notEqual(decideAccess({ user: { last_sign_in_at: new Date().toISOString() }, state: st, aal: "aal1", hasVerifiedFactor }), "ok");
});
test("TOTP code validation", () => {
  assert.equal(isTotpCode("123456"), true); assert.equal(isTotpCode(" 123456 "), true);
  for (const bad of ["12345", "1234567", "12a456", "", null, 123456]) assert.equal(isTotpCode(bad), false);
});
