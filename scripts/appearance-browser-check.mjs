// Browser check of Settings → Appearance against a running production build (npm run build && npx next start -p 3199):
//   BASE=http://localhost:3199 node scripts/appearance-browser-check.mjs        (needs Playwright's chromium; each page load can be slow without a real Supabase URL)
// Covers the init script, the CSS wiring (light / dark / explicit theme), rejection of junk values and the font file loading under the CSP.
// It uses font style 3, so public/fonts/brand/style-3.woff must exist.
import { chromium } from "@playwright/test";
const BASE = process.env.BASE || "http://localhost:3199";
const TEST_VARS = "#112233|#445566|#778899|#aabbcc|#ddeeff|#102030";   // light blue|wash|ink, dark blue|wash|ink (arbitrary, to test wiring only)
const results = []; const ok = (c, m) => { results.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const browser = await chromium.launch();
async function open(store, scheme = "light") {
  const ctx = await browser.newContext({ colorScheme: scheme });
  await ctx.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } catch {} }, store);
  const page = await ctx.newPage(); const csp = []; page.on("console", (m) => { if (/content security policy/i.test(m.text())) csp.push(m.text()); });
  for (let i = 0; i < 3; i++) { try { await page.goto(BASE + "/", { waitUntil: "domcontentloaded" }); break; } catch (e) { if (i === 2) throw e; await page.waitForTimeout(500); } }
  await page.waitForSelector(".brand-name");
  return { ctx, page, csp };
}
const cssVar = (page, n) => page.evaluate((x) => getComputedStyle(document.documentElement).getPropertyValue(x).trim().toLowerCase(), n);

// 1. defaults: nothing applied, the stylesheet's own blue
{ const { ctx, page } = await open({});
  ok((await page.evaluate(() => document.documentElement.dataset.accent)) === undefined, "default: no data-accent");
  ok((await page.evaluate(() => document.documentElement.dataset.brandFont)) === undefined, "default: no data-brand-font");
  ok((await cssVar(page, "--blue")) === "#7fb6f0", "default: --blue is the built-in light blue");
  const fam = await page.evaluate(() => getComputedStyle(document.querySelector(".brand-name")).fontFamily);
  ok(!/M2M Style/.test(fam), "default: header name uses the normal font (" + fam.slice(0, 30) + ")");
  await ctx.close(); }
// 2. custom accent, light OS
{ const { ctx, page } = await open({ "m2m-accent": "#e5534b", "m2m-accent-vars": TEST_VARS }, "light");
  ok((await page.evaluate(() => document.documentElement.dataset.accent)) === "custom", "custom: data-accent set before first paint");
  ok((await cssVar(page, "--blue")) === "#112233" && (await cssVar(page, "--blue2")) === "#445566" && (await cssVar(page, "--accent-ink")) === "#778899", "custom + light OS: light colours drive --blue/--blue2/--accent-ink");
  await ctx.close(); }
// 3. custom accent, dark OS
{ const { ctx, page } = await open({ "m2m-accent-vars": TEST_VARS }, "dark");
  ok((await cssVar(page, "--blue")) === "#aabbcc" && (await cssVar(page, "--blue2")) === "#ddeeff" && (await cssVar(page, "--accent-ink")) === "#102030", "custom + dark OS: dark colours apply");
  await ctx.close(); }
// 4. explicit theme beats the OS
{ const a = await open({ "m2m-accent-vars": TEST_VARS, "m2m-theme": "light" }, "dark");
  ok((await cssVar(a.page, "--blue")) === "#112233", "explicit light theme on a dark OS -> light colours"); await a.ctx.close();
  const b = await open({ "m2m-accent-vars": TEST_VARS, "m2m-theme": "dark" }, "light");
  ok((await cssVar(b.page, "--blue")) === "#aabbcc", "explicit dark theme on a light OS -> dark colours"); await b.ctx.close(); }
// 5. junk in storage is ignored (the init script validates every colour)
for (const junk of ["red;x|a|b", "#112233|#445566", "#112233|#445566|#778899|#aabbcc|#ddeeff|url(x)", "<script>|1|2|3|4|5"]) {
  const { ctx, page } = await open({ "m2m-accent-vars": junk });
  ok((await page.evaluate(() => document.documentElement.dataset.accent)) === undefined && (await cssVar(page, "--blue")) === "#7fb6f0", "junk ignored: " + junk.slice(0, 28));
  await ctx.close(); }
// 6. app-name style: attribute, CSS rule, real font file under the CSP
{ const { ctx, page, csp } = await open({ "m2m-brand-font": "3" });
  ok((await page.evaluate(() => document.documentElement.dataset.brandFont)) === "3", "style 3: data-brand-font set");
  const cs = await page.evaluate(() => { const s = getComputedStyle(document.querySelector(".brand-name")); return { f: s.fontFamily, w: s.fontWeight }; });
  ok(cs.f.startsWith('"M2M Style 3"') && cs.w === "400", "style 3: header name font-family + weight (" + cs.f.slice(0, 24) + ", " + cs.w + ")");
  const loaded = await page.evaluate(async () => { await document.fonts.load('20px "M2M Style 3"', "M2M"); return document.fonts.check('20px "M2M Style 3"', "M2M") && [...document.fonts].some((f) => f.family.includes("M2M Style 3") && f.status === "loaded"); });
  ok(loaded, "style 3: the font file loaded (same-origin /fonts/brand/style-3.woff)");
  ok(csp.length === 0, "no Content-Security-Policy violations" + (csp.length ? ": " + csp[0].slice(0, 120) : ""));
  await ctx.close(); }
{ const { ctx, page } = await open({ "m2m-brand-font": "99" });   // out-of-range id: the init script does not apply it
  const fam = await page.evaluate(() => getComputedStyle(document.querySelector(".brand-name")).fontFamily);
  ok(!/M2M Style/.test(fam), "unknown style id falls back to the plain name");
  await ctx.close(); }
await browser.close();
const failed = results.filter((r) => !r[0]).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`); process.exit(failed ? 1 : 0);
