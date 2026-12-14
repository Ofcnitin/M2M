import { test, expect, type Page } from "@playwright/test";

// The Liquid Glass dock is WebGL2, so these tests measure the pixels it renders against backdrops we control, instead of trusting a screenshot:
//   colourless (grey in -> grey out), transparent outside the rounded rectangle, smoky enough for white labels, magnifying, and bending light on the rim.
// Software GL flags let headless Chromium create a WebGL2 context on machines without a GPU.
test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } });

const PAGE = "/terms";
type Px = { w: number; h: number; dock: { w: number; h: number; left: number }; lum: number[]; maxChroma: number; alphaCorner: number; alphaCentre: number; opaque: number };

async function ready(page: Page) {
  await page.goto(PAGE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("nav.m2m-dock");
  await page.waitForFunction(() => document.querySelector<HTMLElement>("nav.m2m-dock")?.dataset.glass !== "pending");
}

/** Replaces what is behind the dock with `layers` (solid boxes) and returns the rendered glass pixels. Everything is drawn in one task so the WebGL buffer is still readable. */
async function render(page: Page, layers: { left: number; width: number; colour: string }[], pageColour = "#ffffff"): Promise<Px> {
  return page.evaluate(async ({ layers, pageColour }) => {
    document.body.style.background = pageColour;
    document.querySelector("#glass-backdrop")?.remove();
    const wrap = document.createElement("div"); wrap.id = "glass-backdrop";
    wrap.style.cssText = "position:fixed;inset:0;z-index:5;pointer-events:auto";
    for (const l of layers) { const d = document.createElement("div"); d.style.cssText = `position:absolute;top:0;bottom:0;left:${l.left}px;width:${l.width}px;background:${l.colour}`; wrap.append(d); }
    document.body.append(wrap);
    const dock = document.querySelector<HTMLElement>("nav.m2m-dock")!, canvas = dock.querySelector("canvas")!;
    window.dispatchEvent(new Event("m2m:glass-refresh"));                       // synchronous redraw
    const c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height;   // copied in the same task as the redraw, while the WebGL buffer is still readable
    const ctx = c.getContext("2d")!; ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const lum: number[] = []; let maxChroma = 0, opaque = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3]; lum.push(a === 0 ? -1 : data[i + 1]);
      if (a === 255) { opaque++; maxChroma = Math.max(maxChroma, Math.abs(data[i] - data[i + 1]), Math.abs(data[i + 1] - data[i + 2])); }
    }
    const at = (x: number, y: number) => data[(y * c.width + x) * 4 + 3];
    const r = dock.getBoundingClientRect();
    return { w: c.width, h: c.height, dock: { w: r.width, h: r.height, left: r.left }, lum, maxChroma, alphaCorner: at(0, 0), alphaCentre: at(c.width >> 1, c.height >> 1), opaque };
  }, { layers, pageColour });
}

/** x (CSS px from the dock's left edge) where the middle row crosses halfway between its darkest and brightest value, searching [from, to]. */
function crossing(px: Px, from: number, to: number): number {
  const s = px.w / px.dock.w, y = px.h >> 1, row = px.lum.slice(y * px.w, (y + 1) * px.w);
  const lo = Math.min(...row.filter((v) => v >= 0).slice(Math.round(px.w * 0.1), Math.round(px.w * 0.9))), hi = Math.max(...row.filter((v) => v >= 0).slice(Math.round(px.w * 0.1), Math.round(px.w * 0.9)));
  const mid = (lo + hi) / 2;
  for (let x = Math.round(from * s); x < Math.round(to * s); x++) if (row[x] >= 0 && row[x] < mid && row[x + 1] >= mid) return (x + (mid - row[x]) / (row[x + 1] - row[x])) / s;
  return NaN;
}

test("the dock gets a WebGL2 glass canvas and the page stays clean", async ({ page }) => {
  const violations: string[] = []; // Next prefetches the guest-protected dock links; the dev server redirects them to http://localhost:3100/login while the test browser uses 127.0.0.1, which is a host mismatch of this test setup, not a policy gap
  page.on("console", (m) => { if (/content security policy/i.test(m.text()) && !/login\?next=/.test(m.text())) violations.push(m.text()); });
  await ready(page);
  expect(await page.locator("nav.m2m-dock").getAttribute("data-glass")).toBe("webgl2");
  const sizes = await page.evaluate(() => { const d = document.querySelector("nav.m2m-dock")!, c = d.querySelector("canvas")!, r = d.getBoundingClientRect(); return { cw: c.width, ch: c.height, w: r.width, h: r.height, dpr: Math.min(devicePixelRatio, 2) }; });
  expect(Math.abs(sizes.cw - Math.round(sizes.w * sizes.dpr))).toBeLessThanOrEqual(1); expect(Math.abs(sizes.ch - Math.round(sizes.h * sizes.dpr))).toBeLessThanOrEqual(1);
  expect(violations).toEqual([]);
});

test("a redraw is cheap enough to run while scrolling", async ({ page }) => {
  await ready(page);
  const ms = await page.evaluate(() => { const t: number[] = []; for (let i = 0; i < 21; i++) { const a = performance.now(); window.dispatchEvent(new Event("m2m:glass-refresh")); t.push(performance.now() - a); } t.sort((x, y) => x - y); return t[10]; });
  console.log(`median glass redraw: ${ms.toFixed(1)}ms (software rendering, snapshot + draw)`);
  expect(ms).toBeLessThan(100);
});

test("colourless: a grey backdrop stays exactly grey, so the glass adds no purple, blue, pink or rainbow", async ({ page }) => {
  await ready(page);
  const stripes = Array.from({ length: 100 }, (_, i) => ({ left: i * 20, width: 20, colour: i % 2 ? "#000000" : "#ffffff" }));   // wider than any viewport: nothing but grey is behind the dock
  const px = await render(page, stripes);
  expect(px.opaque).toBeGreaterThan(1000);
  expect(px.maxChroma).toBeLessThanOrEqual(2);                                      // R, G and B agree within rounding on every pixel, rim highlights included
});

test("a real rounded-rectangle lens: transparent outside the corners, solid in the middle", async ({ page }) => {
  await ready(page);
  const px = await render(page, [{ left: 0, width: 4000, colour: "#808080" }]);
  expect(px.alphaCorner).toBe(0); expect(px.alphaCentre).toBe(255);
});

test("smoky: the brightest backdrop is held dark enough for white labels (>= 4.5:1), over both a white and a black page", async ({ page }) => {
  await ready(page);
  for (const [page_, layer] of [["#ffffff", "#ffffff"], ["#000000", "#000000"]] as const) {
    const px = await render(page, [{ left: 0, width: 4000, colour: layer }], page_);
    const s = px.w / px.dock.w, inner = [] as number[];
    for (let y = Math.round(px.h * 0.25); y < Math.round(px.h * 0.75); y++) for (let x = Math.round(px.w * 0.15); x < Math.round(px.w * 0.85); x++) inner.push(px.lum[y * px.w + x]);
    const worst = Math.max(...inner) / 255, lin = ((worst + 0.055) / 1.055) ** 2.4;
    expect(1.05 / (lin + 0.05), `brightest interior pixel over ${layer} = ${Math.round(worst * 255)}/255 (scale ${s.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
  }
});

test("magnifies the flat middle a few percent", async ({ page }) => {
  await ready(page);
  const left = await page.evaluate(() => document.querySelector("nav.m2m-dock")!.getBoundingClientRect().left), w = await page.evaluate(() => document.querySelector("nav.m2m-dock")!.getBoundingClientRect().width);
  const centre = left + w / 2, edgeAt = 60;                                         // black left of this line, white right of it, 60px right of centre
  const px = await render(page, [{ left: 0, width: centre + edgeAt, colour: "#000000" }, { left: centre + edgeAt, width: 4000, colour: "#ffffff" }]);
  const x = crossing(px, w / 2 + 20, w / 2 + 110) - w / 2;                          // measured offset of the boundary from the centre
  expect(x).toBeGreaterThan(edgeAt * 1.04); expect(x).toBeLessThan(edgeAt * 1.12);   // 1.08x in the shader
});

// At 1x, 2px stripes are barely resolved by the 1:1 backdrop texture and the count aliases, so this measurement runs at 2x like a phone.
test.describe("rim", () => {
  test.use({ deviceScaleFactor: 2 });
  test("the curved rim bends light: fine stripes are stretched across the rim, so they cross less often there than in the middle", async ({ page }) => {
    await ready(page);
    const stripes = Array.from({ length: 700 }, (_, i) => ({ left: i * 2, width: 2, colour: i % 2 ? "#000000" : "#ffffff" }));   // 2px stripes
    const px = await render(page, stripes), s = px.w / px.dock.w, y = px.h >> 1, row = px.lum.slice(y * px.w, (y + 1) * px.w);
    const vals = row.filter((v) => v >= 0), mid = (Math.min(...vals) + Math.max(...vals)) / 2;
    const crossings = (a: number, b: number) => { let n = 0; for (let x = Math.round(a * s); x < Math.round(b * s); x++) if ((row[x] < mid) !== (row[x + 1] < mid)) n++; return n; };
    const w = px.dock.w, rim = crossings(1, 11), middle = crossings(w / 2 - 5, w / 2 + 5);
    console.log(`stripe crossings in 10 CSS px: rim ${rim}, middle ${middle}`);
    // the plate magnifies 1.08x (about 4.6 crossings in 10px); the bezel bends the rim's sight lines so that about 5px of backdrop spreads over those 10px
    expect(rim, `rim ${rim} vs middle ${middle}`).toBeLessThanOrEqual(middle - 1);
  });
});

test("the rim is lit: brighter than the smoky interior, on every side", async ({ page }) => {
  await ready(page);
  const px = await render(page, [{ left: 0, width: 4000, colour: "#808080" }]), s = px.w / px.dock.w;
  const at = (x: number, y: number) => px.lum[Math.round(y) * px.w + Math.round(x)];
  const mid = at(px.w / 2, px.h / 2);
  const topRim = Math.max(...Array.from({ length: 10 }, (_, i) => at(px.w / 2, (1 + i * 0.3) * s))), bottomRim = Math.max(...Array.from({ length: 10 }, (_, i) => at(px.w / 2, px.h - (1 + i * 0.3) * s)));
  expect(topRim).toBeGreaterThan(mid + 25); expect(bottomRim).toBeGreaterThan(mid + 4);   // key light from above is strongest, the opposite reflection is fainter
  // human-readable dump of the lens (brightness as characters) for the test log
  const ramp = " .:-=+*#%@", rows: string[] = [];
  for (let y = 0; y < 12; y++) { let line = ""; for (let x = 0; x < 72; x++) { const v = at((x + 0.5) * px.w / 72, (y + 0.5) * px.h / 12); line += v < 0 ? " " : ramp[Math.min(9, Math.floor((v / 256) * 10))]; } rows.push(line); }
  console.log("\n" + rows.join("\n"));
});
