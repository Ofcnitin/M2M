import { test, expect } from "@playwright/test";

// Backend-contract journeys. They talk to a REAL Supabase stack (disposable local `supabase start`, or a
// staging project) through its public REST/Auth endpoints with the ANON key only — exactly what any attacker
// holds. They are skipped (not faked) unless:
//   E2E_SUPABASE_URL=http://127.0.0.1:54321   E2E_SUPABASE_ANON_KEY=<anon key>
// Never point these at production. Local Auth must have email confirmations OFF (supabase/config.toml).
const URL_ = process.env.E2E_SUPABASE_URL;
const ANON = process.env.E2E_SUPABASE_ANON_KEY;
test.skip(!URL_ || !ANON, "needs E2E_SUPABASE_URL and E2E_SUPABASE_ANON_KEY (disposable/staging Supabase only)");

const H = { apikey: ANON ?? "", "Content-Type": "application/json" };
const iso = (yearsAgo: number, dayShift = 0) => {
  const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - yearsAgo); d.setUTCDate(d.getUTCDate() + dayShift);
  return d.toISOString().slice(0, 10);
};
const uniq = () => `e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function signUp(request: import("@playwright/test").APIRequestContext, meta: Record<string, unknown>) {
  const id = uniq();
  return request.post(`${URL_}/auth/v1/signup`, { headers: H, data: { email: `${id}@e2e.test`, password: "Passw0rd!e2e", data: { username: id, ...meta } } });
}

test.describe("registration is enforced by the database, not the form", () => {
  test("missing DOB is rejected", async ({ request }) => { expect((await signUp(request, {})).ok()).toBe(false); });
  test("blank / free-form / impossible DOB is rejected", async ({ request }) => {
    for (const v of ["", "infinity", "epoch", "yesterday", "2024-02-31", "01/01/2000"]) {
      expect((await signUp(request, { date_of_birth: v })).ok(), `DOB ${JSON.stringify(v)}`).toBe(false);
    }
  });
  test("future and under-13 DOB are rejected, exactly-13 is accepted", async ({ request }) => {
    expect((await signUp(request, { date_of_birth: iso(0, 1) })).ok()).toBe(false);
    expect((await signUp(request, { date_of_birth: iso(13, 1) })).ok()).toBe(false);
    expect((await signUp(request, { date_of_birth: iso(13) })).ok()).toBe(true);
  });
  test("a valid adult registers", async ({ request }) => { expect((await signUp(request, { date_of_birth: "1990-01-01" })).ok()).toBe(true); });
});

test.describe("anonymous clients cannot read private profile data or probe eligibility", () => {
  test("DOB / age-policy columns are not selectable", async ({ request }) => {
    for (const col of ["date_of_birth", "age_policy_version", "age_policy_accepted_at", "show_mature_content"]) {
      const r = await request.get(`${URL_}/rest/v1/profiles?select=${col}&limit=1`, { headers: H });
      expect(r.ok(), `column ${col} must be denied`).toBe(false);
    }
    expect((await request.get(`${URL_}/rest/v1/profiles?select=*&limit=1`, { headers: H })).ok()).toBe(false);
  });
  test("public profile columns remain readable", async ({ request }) => {
    expect((await request.get(`${URL_}/rest/v1/profiles?select=id,username,display_name&limit=1`, { headers: H })).ok()).toBe(true);
  });
  test("profile content columns are not directly readable; they come through get_public_profile (0040)", async ({ request }) => {
    for (const col of ["biography", "headline", "location", "banner_url", "profile_visibility", "follower_count", "following_count"]) {
      const r = await request.get(`${URL_}/rest/v1/profiles?select=${col}&limit=1`, { headers: H });
      expect(r.ok(), `column ${col} must be denied`).toBe(false);
    }
    expect((await request.post(`${URL_}/rest/v1/rpc/my_profile_settings`, { headers: H, data: {} })).ok()).toBe(false);
  });
  test("is_mature_eligible and rate_limit_hit are not callable anonymously", async ({ request }) => {
    expect((await request.post(`${URL_}/rest/v1/rpc/is_mature_eligible`, { headers: H, data: { uid: "00000000-0000-0000-0000-000000000001" } })).ok()).toBe(false);
    expect((await request.post(`${URL_}/rest/v1/rpc/rate_limit_hit`, { headers: H, data: { p_key: "x", p_limit: 1, p_window_seconds: 60 } })).ok()).toBe(false);
  });
});

test.describe("mature content is globally disabled by default", () => {
  test("the switch reads false", async ({ request }) => {
    const r = await request.post(`${URL_}/rest/v1/rpc/mature_content_enabled`, { headers: H, data: {} });
    expect(r.ok()).toBe(true);
    expect(await r.json()).toBe(false);
  });
  test("an authenticated adult still sees no mature rows and is not eligible", async ({ request }) => {
    const id = uniq();
    const up = await request.post(`${URL_}/auth/v1/signup`, { headers: H, data: { email: `${id}@e2e.test`, password: "Passw0rd!e2e", data: { username: id, date_of_birth: "1990-01-01", age_policy_accepted: true, age_policy_version: "2026-11-v1" } } });
    expect(up.ok()).toBe(true);
    const token = (await up.json()).access_token as string | undefined;
    test.skip(!token, "email confirmation is ON in this project; use a confirmations-off local stack");
    const auth = { ...H, Authorization: `Bearer ${token}` };
    const mature = await request.get(`${URL_}/rest/v1/series?content_rating=eq.mature&select=id`, { headers: auth });
    expect(await mature.json()).toEqual([]);
    const me = await request.post(`${URL_}/rest/v1/rpc/my_age_status`, { headers: auth, data: {} });
    expect(me.ok()).toBe(true);
    const row = (await me.json()) as unknown;
    expect(JSON.stringify(row)).not.toMatch(/"(eligible|can_access_mature|mature_eligible)":\s*true/);
  });
});

test.describe("abuse limits apply to direct PostgREST writes", () => {
  test("oversized report reason is rejected for an authenticated user", async ({ request }) => {
    const id = uniq();
    const up = await request.post(`${URL_}/auth/v1/signup`, { headers: H, data: { email: `${id}@e2e.test`, password: "Passw0rd!e2e", data: { username: id, date_of_birth: "1990-01-01" } } });
    const token = (await up.json()).access_token as string | undefined;
    test.skip(!token, "email confirmation is ON in this project");
    const uid = (await up.json()).user?.id as string;
    const r = await request.post(`${URL_}/rest/v1/reports`, { headers: { ...H, Authorization: `Bearer ${token}` }, data: { reporter_id: uid, target_type: "series", target_id: "00000000-0000-0000-0000-000000000001", reason: "x".repeat(201) } });
    expect(r.ok()).toBe(false);
  });
});
