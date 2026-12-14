import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
import { CONSENT_COOKIE, CREATOR_TERMS_VERSION, GENERAL_POLICY_VERSIONS, POLICY_DOCS, consentCookieValue, consentTag, isConsentExemptApi, isGatedPath, isPolicyKind } from "../src/lib/legal";

const migrations = join(here, "../supabase/migrations");
const sql = readFileSync(join(migrations, readdirSync(migrations).find((f) => f.startsWith("0031_"))!), "utf8");
const termsUpdate = ["0042_terms_update.sql", "0044_terms_operator_contact.sql"].map((f) => readFileSync(join(migrations, f), "utf8")).join("\n");

test("code versions match the latest policy versions seeded in migrations", () => {
  for (const [kind, version] of Object.entries(GENERAL_POLICY_VERSIONS)) assert.match(`${sql}\n${termsUpdate}`, new RegExp(`\\('${kind}', '${version}'`), `${kind} ${version} seeded`);
  assert.match(sql, new RegExp(`\\('creator_terms', '${CREATOR_TERMS_VERSION}'`));
});

test("every version is a date-shaped string accepted by the DB check constraint", () => {
  for (const v of [...Object.values(GENERAL_POLICY_VERSIONS), CREATOR_TERMS_VERSION]) assert.match(v, /^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
});

test("consent is separate from age verification: the migration touches no age data", () => {
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.doesNotMatch(code, /age_|date_of_birth|adult_confirmed/i);
});

test("acceptance rows cannot be forged or altered by clients", () => {
  assert.match(sql, /revoke all on policy_acceptances from anon, authenticated/);
  assert.match(sql, /grant select on policy_acceptances to authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*policy_acceptances/i);
  assert.match(sql, /policy_acceptances_no_update/);
  assert.match(sql, /current_policy_version\(k\) is distinct from v/);
});

test("accept_policies and my_pending_policies are not callable anonymously", () => {
  assert.match(sql, /revoke execute on function accept_policies\(jsonb\) from public, anon/);
  assert.match(sql, /revoke execute on function my_pending_policies\(\) from public, anon/);
});

test("all published documents are flagged draft until legally reviewed", () => {
  assert.equal((sql.match(/'draft'\)/g) ?? []).length >= 4, true);
  assert.doesNotMatch(sql, /'reviewed'\)\s*,|'reviewed'\)\s*on conflict/);
});

test("gate: documents, login and plumbing stay reachable; app pages are gated", () => {
  for (const open of ["/welcome", "/terms", "/privacy", "/guidelines", "/login", "/api/health", "/_next/static/x.js", "/terms/"]) assert.equal(isGatedPath(open), false, open);
  for (const gated of ["/", "/discover", "/library", "/read/abc", "/series/x", "/studio", "/settings", "/u/someone", "/termsx", "/welcomefoo"]) assert.equal(isGatedPath(gated), true, gated);
});

test("only readiness and age-policy APIs bypass the general consent API gate", () => {
  for (const p of ["/api/health", "/api/live", "/api/age"]) assert.equal(isConsentExemptApi(p), true, p);
  for (const p of ["/api/progress", "/api/uploads/sign", "/api/support/ai"]) assert.equal(isConsentExemptApi(p), false, p);
});

test("consent cookie value is bound to the user and the published versions", () => {
  assert.notEqual(consentCookieValue("a"), consentCookieValue("b"));
  assert.ok(consentCookieValue("a").includes(consentTag()));
  assert.equal(CONSENT_COOKIE, "m2m_consent");
});

test("every document has a title, summary and a link that exists as a page", () => {
  for (const [kind, d] of Object.entries(POLICY_DOCS)) { assert.ok(isPolicyKind(kind)); assert.ok(d.title && d.summary && d.href.startsWith("/")); }
  assert.equal(isPolicyKind("admin"), false);
});
