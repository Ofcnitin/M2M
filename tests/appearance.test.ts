import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCENT_PRESETS, ACCENT_VAR_NAMES, BRAND_FONTS, DEFAULT_ACCENT, accentVars, applyAccentPref, applyBrandFontPref, contrast, deriveAccent, luminance,
  normalizeHex, parseAccent, parseBrandFont,
} from "../src/lib/appearance";

const doc = () => {
  const props = new Map<string, string>();
  return { props, documentElement: { dataset: {} as Record<string, string | undefined>, style: { setProperty: (k: string, v: string) => { props.set(k, v); }, removeProperty: (k: string) => props.delete(k) } } };
};

test("appearance: colour codes are normalised and anything else is rejected", () => {
  assert.equal(normalizeHex("#E5534B"), "#e5534b"); assert.equal(normalizeHex("e5534b"), "#e5534b"); assert.equal(normalizeHex("  #f80 "), "#ff8800"); assert.equal(normalizeHex("F80"), "#ff8800");
  for (const bad of ["", "#", "red", "#12", "#12345", "#1234567", "#ggg", "#12345g", "rgb(1,2,3)", "#fff; x:y", null, undefined, 12, {}]) assert.equal(normalizeHex(bad), null, String(bad));
});

test("appearance: the default blue is stored as 'no override'; other colours are kept", () => {
  assert.equal(parseAccent(DEFAULT_ACCENT), null); assert.equal(parseAccent("#7FB6F0"), null); assert.equal(parseAccent("7fb6f0"), null);
  assert.equal(parseAccent("#e5534b"), "#e5534b"); assert.equal(parseAccent("nonsense"), null); assert.equal(parseAccent(null), null);
});

test("appearance: exactly 8 presets, the first is the default blue, all are valid and distinct", () => {
  assert.equal(ACCENT_PRESETS.length, 8); assert.equal(ACCENT_PRESETS[0].hex, DEFAULT_ACCENT);
  assert.equal(new Set(ACCENT_PRESETS.map((p) => p.hex)).size, 8); assert.equal(new Set(ACCENT_PRESETS.map((p) => p.id)).size, 8);
  for (const p of ACCENT_PRESETS) assert.equal(normalizeHex(p.hex), p.hex, p.id);
});

test("appearance: derived colours stay readable in both themes, for every preset and for awkward inputs", () => {
  // deterministic pseudo-random colours plus the extremes (black, white, greys, pure primaries)
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
  const inputs = [...ACCENT_PRESETS.map((p) => p.hex), "#000000", "#ffffff", "#808080", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#fffffe", "#010101",
    ...Array.from({ length: 300 }, () => "#" + (rnd() % 0x1000000).toString(16).padStart(6, "0"))];
  for (const hex of inputs) {
    const { light, dark } = deriveAccent(hex);
    assert.ok(contrast(light.ink, "#e8eef6") >= 4.5, `light ink ${hex} -> ${light.ink}`);          // text/outline colour on the page
    assert.ok(contrast(dark.ink, "#15181d") >= 4.5, `dark ink ${hex} -> ${dark.ink}`);
    assert.ok(contrast(light.blue, "#000000") >= 4.5, `black text on light fill ${hex} -> ${light.blue}`);  // buttons carry the ink colour
    assert.ok(luminance(light.blue) <= 0.5501 && luminance(dark.blue) <= 0.3801 && luminance(dark.blue) >= 0.1499, `fill bands ${hex}`);
    for (const c of [light.blue, light.wash, light.ink, dark.blue, dark.wash, dark.ink]) assert.match(c, /^#[0-9a-f]{6}$/, hex);
  }
});

test("appearance: a colour that is already readable is not altered", () => {
  const d = deriveAccent("#7fb6f0");                       // the built-in blue sits inside both bands
  assert.equal(d.light.blue, "#7fb6f0");
});

test("appearance: serialised variables have six valid colours, in the order the init script expects", () => {
  const v = accentVars("#e5534b").split("|"); assert.equal(v.length, 6); for (const c of v) assert.match(c, /^#[0-9a-f]{6}$/);
  const d = deriveAccent("#e5534b"); assert.deepEqual(v, [d.light.blue, d.light.wash, d.light.ink, d.dark.blue, d.dark.wash, d.dark.ink]);
  assert.equal(ACCENT_VAR_NAMES.length, 6);
});

test("appearance: applying an accent sets the variables and marker; clearing removes them all", () => {
  const d = doc();
  applyAccentPref("#9b72e0", d);
  assert.equal(d.documentElement.dataset.accent, "custom"); assert.equal(d.props.size, 6);
  for (const n of ACCENT_VAR_NAMES) assert.match(d.props.get(n) ?? "", /^#[0-9a-f]{6}$/);
  applyAccentPref(null, d);
  assert.equal(d.documentElement.dataset.accent, undefined); assert.equal(d.props.size, 0);
  applyAccentPref("#9b72e0", { documentElement: { dataset: {} } });   // a document without a style object (tests, SSR) is tolerated
});

test("appearance: app-name styles — six numbered styles, plain text is the absence of a choice", () => {
  assert.deepEqual(BRAND_FONTS.map((f) => f.id), ["1", "2", "3", "4", "5", "6"]); assert.deepEqual(BRAND_FONTS.map((f) => f.label), ["Style 1", "Style 2", "Style 3", "Style 4", "Style 5", "Style 6"]);
  assert.equal(parseBrandFont("3"), "3"); for (const bad of ["0", "7", "", "plain", null, undefined, 3, "3 "]) assert.equal(parseBrandFont(bad), null, String(bad));
  const d = doc(); applyBrandFontPref("2", d); assert.equal(d.documentElement.dataset.brandFont, "2"); applyBrandFontPref(null, d); assert.equal(d.documentElement.dataset.brandFont, undefined);
});
