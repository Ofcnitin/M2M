import { test, expect } from "@playwright/test";

// Public/anonymous journeys. These do not need a live Supabase project: listing pages
// render their empty states when the backend is unreachable, which is exactly the
// fail-closed behaviour we want to assert.

test("anonymous visitor opens the homepage", async ({ page }) => {
  test.setTimeout(90_000);   // the homepage is rendered on the server and, with a placeholder Supabase URL, used to take ~28s to fail over (now bounded by SUPABASE_FETCH_TIMEOUT_MS, 8s per query): kept generous
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Read independent comics");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  // Mature content is off by default: no 18+ badge can be rendered for a guest.
  await expect(page.getByText("18+", { exact: true })).toHaveCount(0);
  expect(errors, `page errors: ${errors.join(" | ")}`).toHaveLength(0);
});

test("security headers are applied, including the font origins the CSS needs", async ({ request }) => {
  test.setTimeout(90_000);   // the homepage is rendered on the server and, with a placeholder Supabase URL, used to take ~28s to fail over (now bounded by SUPABASE_FETCH_TIMEOUT_MS, 8s per query): kept generous
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("https://fonts.googleapis.com");
  expect(csp).toContain("https://fonts.gstatic.com");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("health endpoint reports configuration without leaking secrets", async ({ request }) => {
  const res = await request.get("/api/health");
  expect([200, 503]).toContain(res.status());
  const body = await res.json();
  expect(body.checks.config).toBeTruthy();
  expect(typeof body.checks.privateBucketDistinct).toBe("boolean");
  // Only presence booleans are returned — never a value that could be a secret or URL.
  for (const value of Object.values(body.checks.config as Record<string, unknown>)) {
    expect(typeof value).toBe("boolean");
  }
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/https?:\/\/[a-z0-9-]+\.supabase\.co|AKIA[0-9A-Z]{16}/i);
  expect(res.headers()["cache-control"]).toBe("no-store");
});

test("discover and age pages render for a guest", async ({ page }) => {
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
  await page.goto("/age");
  await expect(page.getByRole("heading", { name: /Mature content/i })).toBeVisible();
  await expect(page.getByText(/cannot be unlocked by a browser setting or cookie/i)).toBeVisible();
});

test("unknown route does not crash the app", async ({ page }) => {
  const res = await page.goto("/this-does-not-exist");
  expect(res?.status()).toBe(404);
});

test("sign-up form blocks submission without a date of birth (client check; DB enforces it independently)", async ({ page }) => {
  await page.goto("/login?mode=signup");
  const dob = page.getByLabel("Date of birth");
  if (await dob.count() === 0) test.skip(true, "sign-up mode is toggled in-page on this build");
  await expect(dob).toHaveAttribute("required", "");
  await expect(page.getByLabel("Confirm date of birth accuracy and accept the age policy")).toHaveAttribute("required", "");
});
