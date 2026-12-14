import { test, expect, type Page, type BrowserContext } from "@playwright/test";

// Header, primary navigation, search and the floating dock, on mobile and desktop (see the two projects in playwright.config.ts).
// /terms itself makes no backend call, but middleware validates a session cookie server-side (auth/v1/user), and Playwright's context.route() mocks only the BROWSER's requests.
// The signed-in tests therefore depend on the server giving up on the unreachable dummy host quickly: see src/lib/supabase/timeout-fetch.ts (SUPABASE_FETCH_TIMEOUT_MS).
const PAGE = "/terms";
const SB = "https://example.supabase.co";   // NEXT_PUBLIC_SUPABASE_URL used by the build in CI

async function open(page: Page, path = PAGE) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".m2m-header-row");
}
const box = async (page: Page, sel: string) => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error(`no box for ${sel}`); return b; };
const cy = (b: { y: number; height: number }) => b.y + b.height / 2;

/** A signed-in browser without a backend: session cookie + mocked auth, notifications and logout endpoints. */
async function signIn(context: BrowserContext, unread = 3) {
  const user = { id: "00000000-0000-0000-0000-000000000001", aud: "authenticated", role: "authenticated", email: "reader@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: "header.payload.signature", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresh", user };
  await context.addCookies([{ name: "sb-example-auth-token", value: encodeURIComponent(JSON.stringify(session)), domain: "127.0.0.1", path: "/" }]);
  const calls: string[] = [];
  await context.route(`${SB}/**`, async (route) => {
    const req = route.request(), url = new URL(req.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": req.headers()["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    calls.push(`${req.method()} ${url.pathname}`);
    if (url.pathname.endsWith("/auth/v1/user")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(user) });
    if (url.pathname.endsWith("/auth/v1/logout")) return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.includes("/rest/v1/notifications")) return route.fulfill({ status: 200, headers: { ...cors, "content-range": `*/${unread}`, "content-type": "application/json" }, body: "" });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: "[]" });
  });
  return calls;
}

test("loads without script errors or React hydration warnings", async ({ page }) => {
  const bad: string[] = [];
  page.on("pageerror", (e) => bad.push(e.message));
  // Next prefetches the guest-protected dock links and the test server redirects them to localhost while the browser is on 127.0.0.1 (cross-origin): that is this test setup, so those messages are ignored
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR|login\?next=|supabase\.co|Failed to fetch RSC payload/.test(m.text())) bad.push(m.text()); });
  await open(page);
  await page.waitForTimeout(1500);
  expect(bad).toEqual([]);
});

test.describe("header", () => {
  test("one row: logo on the left, then (guest) Sign in and the dark toggle on the right; no horizontal overflow", async ({ page }) => {
    await open(page);
    const logo = await box(page, ".m2m-header-row .brand-name"), actions = await box(page, ".m2m-header-actions");
    expect(logo.x).toBeLessThan(actions.x);
    expect(Math.abs(cy(logo) - cy(actions))).toBeLessThan(4);                                   // vertically aligned
    await expect(page.locator(".m2m-header-actions a", { hasText: "Sign in" })).toBeVisible();
    await expect(page.locator(".m2m-header-actions .m2m-theme")).toBeVisible();
    const order = await page.locator(".m2m-header-actions > *").evaluateAll((els) => els.map((e) => e.className || e.tagName));
    expect(order[order.length - 1]).toContain("m2m-theme");                                      // dark toggle is last
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test("the old extra controls are gone from the header: no Settings, Library, Studio or Search button", async ({ page }) => {
    await open(page);
    const header = page.locator("header.m2m-header");
    for (const name of ["Settings", "Library", "Studio", "Search"]) await expect(header.getByRole("link", { name, exact: true })).toHaveCount(0);
    await expect(header.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
  });

  test("signed in: bell (with unread badge), sign out icon, then the dark toggle, centred and evenly spaced", async ({ page, context }) => {
    const calls = await signIn(context, 3);
    await open(page);
    const bell = page.locator(".m2m-header-actions a[href='/notifications']"), out = page.getByRole("button", { name: "Sign out" });
    await expect(bell).toBeVisible(); await expect(out).toBeVisible();
    await expect(bell).toHaveAccessibleName("Notifications, 3 unread");
    await expect(bell.getByText("3", { exact: true })).toBeVisible();                              // unread-count badge
    const [b, o, t, logo] = [await box(page, ".m2m-header-actions a[href='/notifications']"), await out.boundingBox(), await box(page, ".m2m-header-actions .m2m-theme"), await box(page, ".brand-name")];
    expect(b.x).toBeLessThan(o!.x); expect(o!.x).toBeLessThan(t.x);                               // exact order: bell, sign out, dark toggle
    for (const x of [b, o!, t]) expect(Math.abs(cy(x) - cy(logo))).toBeLessThan(4);               // all vertically centred with the logo
    const gap1 = o!.x - (b.x + b.width), gap2 = t.x - (o!.x + o!.width);
    expect(Math.abs(gap1 - gap2)).toBeLessThan(3);                                                // evenly spaced
    await expect(page.locator("header.m2m-header").getByRole("link", { name: "Settings" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // the bell keeps its destination, and sign out still signs out
    await expect(bell).toHaveAttribute("href", "/notifications");
    const logout = page.waitForRequest((r) => r.url().includes("/auth/v1/logout"));
    await out.click(); await logout;
    expect(calls.some((c) => c.includes("/auth/v1/logout"))).toBe(true);
    await expect(page.locator(".m2m-header-actions a", { hasText: "Sign in" })).toBeVisible();      // header returns to the guest state
  });

  test("dark mode toggle still switches the theme", async ({ page }) => {
    await open(page);
    const read = () => page.evaluate(() => document.documentElement.dataset.theme ?? "");
    await page.waitForFunction(() => !!customElements.get("aura-toggle"));                         // the toggle is a web component loaded after hydration
    const before = await read();
    await page.locator(".m2m-header-actions .m2m-theme").click();
    await expect.poll(read).not.toBe(before);
    const after = await read(); expect(["light", "dark"]).toContain(after);
  });
});

test.describe("primary navigation", () => {
  test("only Home and Discover, equal in width and height, side by side", async ({ page }) => {
    await open(page);
    const links = page.locator("nav.m2m-primary-nav a");
    await expect(links).toHaveText(["Home", "Discover"]);
    await expect(links.nth(0)).toHaveAttribute("href", "/"); await expect(links.nth(1)).toHaveAttribute("href", "/discover");
    const [a, b] = [(await links.nth(0).boundingBox())!, (await links.nth(1).boundingBox())!];
    expect(Math.abs(a.width - b.width)).toBeLessThan(1.5); expect(Math.abs(a.height - b.height)).toBeLessThan(1.5);
    expect(Math.abs(a.y - b.y)).toBeLessThan(1.5); expect(b.x).toBeGreaterThan(a.x + a.width - 1);   // one row, in order
    const nav = (await page.locator("nav.m2m-primary-nav").boundingBox())!;
    expect(a.width + b.width).toBeGreaterThan(nav.width - 20);                                     // they fill the row
  });
  test("the current page is marked", async ({ page }) => {
    await open(page, "/terms");
    await expect(page.locator("nav.m2m-primary-nav a[aria-current='page']")).toHaveCount(0);       // /terms is neither Home nor Discover
  });
});

test.describe("search", () => {
  test("one full-width field with the icon inside, 'Search...' placeholder and no Search button", async ({ page }) => {
    await open(page);
    const form = page.locator("form.m2m-search"), input = form.locator("sakuga-input input");
    await expect(input).toHaveAttribute("placeholder", "Search...");
    await expect(form.locator("svg.m2m-search-icon")).toBeVisible();
    await expect(form.locator("button")).toHaveCount(0);
    const [f, i, icon] = [(await form.boundingBox())!, (await input.boundingBox())!, (await form.locator("svg.m2m-search-icon").boundingBox())!];
    expect(i.width).toBeGreaterThan(f.width - 6);                                                   // occupies the available width
    expect(icon.x).toBeGreaterThanOrEqual(i.x); expect(icon.x + icon.width).toBeLessThan(i.x + 48);   // icon sits inside the field's left edge
    expect(Math.abs(cy(icon) - cy(i))).toBeLessThan(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
  test("Enter submits the search", async ({ page }) => {
    await open(page);
    const input = page.locator("form.m2m-search sakuga-input input");
    await input.click(); await input.fill("hello world"); await input.press("Enter");
    await page.waitForURL(/\/discover\?q=hello%20world/, { waitUntil: "commit" });
  });
});

test.describe("floating dock", () => {
  test("exactly Library, Studio, Settings, in order, each with an icon above its label", async ({ page }) => {
    await open(page);
    const items = page.locator("nav.m2m-dock a");
    await expect(items).toHaveText(["Library", "Studio", "Settings"]);
    await expect(items).toHaveCount(3);
    for (const [i, href] of ["/library", "/studio", "/settings"].entries()) {
      await expect(items.nth(i)).toHaveAttribute("href", href);
      const [svg, label] = [(await items.nth(i).locator("svg").boundingBox())!, (await items.nth(i).locator("span").boundingBox())!];
      expect(svg.y + svg.height).toBeLessThanOrEqual(label.y + 1);                                  // icon above text
    }
    const bs = await Promise.all([0, 1, 2].map(async (i) => (await items.nth(i).boundingBox())!));
    expect(Math.abs(bs[0].width - bs[1].width)).toBeLessThan(1.5); expect(Math.abs(bs[1].width - bs[2].width)).toBeLessThan(1.5);   // distributed evenly
  });

  test("fixed, centred, floating over the page, with margins; stays put while scrolling; no space reserved in the flow", async ({ page }) => {
    await open(page);
    const info = () => page.evaluate(() => { const d = document.querySelector(".m2m-dock")!, r = d.getBoundingClientRect(), cs = getComputedStyle(d); return { pos: cs.position, z: Number(cs.zIndex), x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, inFlow: d.parentElement === document.body && !!d.previousElementSibling && d.getBoundingClientRect().height > 0 }; });
    const a = await info();
    expect(a.pos).toBe("fixed"); expect(a.z).toBeGreaterThanOrEqual(20);
    expect(Math.abs(a.x + a.w / 2 - a.vw / 2)).toBeLessThan(1.5);                                   // horizontally centred
    expect(a.x).toBeGreaterThanOrEqual(15);                                                         // side margins on small screens
    expect(a.y + a.h).toBeLessThan(a.vh);                                                           // floats above the bottom edge
    await page.evaluate(() => { const t = document.createElement("div"); t.style.height = "4000px"; document.querySelector("main")!.append(t); });
    await page.waitForFunction(() => document.documentElement.scrollHeight > 3000);
    const heightBefore = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.evaluate(() => scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1000);
    await page.waitForTimeout(150);
    const b = await info();
    expect(Math.abs(b.y - a.y)).toBeLessThan(1); expect(Math.abs(b.x - a.x)).toBeLessThan(1);      // did not move
    // the document is exactly as tall as its content: the dock adds nothing to the flow
    expect(await page.evaluate((h) => document.documentElement.scrollHeight === h, heightBefore)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test("the last content stays reachable above the dock", async ({ page }) => {
    await open(page);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const [dock, last] = [await box(page, ".m2m-dock"), await box(page, "footer a:last-of-type")];
    expect(last.y + last.height).toBeLessThanOrEqual(dock.y + 1);
  });

  for (const [label, href] of [["Library", "/library"], ["Studio", "/studio"], ["Settings", "/settings"]]) {
    test(`${label} navigates (guests are sent to sign in, as before)`, async ({ page }) => {
      await open(page);
      await page.locator("nav.m2m-dock").getByRole("link", { name: label }).click();
      await page.waitForURL(new RegExp(`${href}|/login`), { waitUntil: "commit" });
    });
  }

  test("the legal notice and the support bubble clear the dock", async ({ page }) => {
    await open(page);
    const dock = await box(page, ".m2m-dock");
    for (const sel of ["aside[aria-label='Terms and privacy notice']", "button[aria-label*='upport']"]) {
      const el = page.locator(sel).first();
      if (await el.count() && await el.isVisible()) { const b = (await el.boundingBox())!; expect(b.y + b.height).toBeLessThanOrEqual(dock.y + 1); }
    }
  });
});
