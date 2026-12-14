import test from "node:test";
import assert from "node:assert/strict";
import { applyContrastPref, applyMotionPref, applyThemePref, effectiveTheme, motionReduced, parseContrastPref, parseMotionPref, parseThemePref } from "../src/lib/theme";
import { READER_DEFAULTS, sanitizeReaderSettings } from "../src/lib/reader-settings";
import { BIOGRAPHY_MAX, DISPLAY_NAME_MAX, parseProfileInput } from "../src/lib/profile-input";

const fakeDoc = () => ({ documentElement: { dataset: {} as Record<string, string | undefined> } });

test("theme: unknown stored values mean 'system'", () => {
  assert.equal(parseThemePref("dark"), "dark");
  assert.equal(parseThemePref("light"), "light");
  for (const v of [null, undefined, "", "auto", "DARK", 3, {}]) assert.equal(parseThemePref(v), "system");
});

test("theme: system follows the OS live; explicit choice wins over the OS", () => {
  assert.equal(effectiveTheme("system", true), "dark");
  assert.equal(effectiveTheme("system", false), "light");
  assert.equal(effectiveTheme("dark", false), "dark");
  assert.equal(effectiveTheme("light", true), "light");
});

test("theme: applying 'system' removes the override so the OS media query takes over", () => {
  const d = fakeDoc();
  applyThemePref("dark", d);
  assert.equal(d.documentElement.dataset.theme, "dark");
  applyThemePref("system", d);
  assert.equal("theme" in d.documentElement.dataset, false);
});

test("motion: the OS reduce request can never be overridden by the in-app setting", () => {
  assert.equal(motionReduced("system", true), true);
  assert.equal(motionReduced("system", false), false);
  assert.equal(motionReduced("reduce", false), true);
  assert.equal(motionReduced("reduce", true), true);
  assert.equal(parseMotionPref("reduce"), "reduce");
  assert.equal(parseMotionPref("allow"), "system");
});

test("motion/contrast attributes are set and cleared", () => {
  const d = fakeDoc();
  applyMotionPref("reduce", d); applyContrastPref("high", d);
  assert.deepEqual(d.documentElement.dataset, { motion: "reduce", contrast: "high" });
  applyMotionPref("system", d); applyContrastPref("normal", d);
  assert.deepEqual(d.documentElement.dataset, {});
  assert.equal(parseContrastPref("high"), "high");
  assert.equal(parseContrastPref("x"), "normal");
});

test("reader settings: malformed or hostile localStorage JSON falls back to defaults", () => {
  assert.deepEqual(sanitizeReaderSettings(null), READER_DEFAULTS);
  assert.deepEqual(sanitizeReaderSettings("string"), READER_DEFAULTS);
  assert.deepEqual(sanitizeReaderSettings({ width: "huge", bg: "<script>", gap: "yes", fit: 5 }), READER_DEFAULTS);
});

test("reader settings: valid values are kept and partial objects are completed", () => {
  assert.deepEqual(sanitizeReaderSettings({ width: "wide", bg: "black", gap: true, fit: "screen" }), { width: "wide", bg: "black", gap: true, fit: "screen" });
  assert.deepEqual(sanitizeReaderSettings({ width: "narrow" }), { ...READER_DEFAULTS, width: "narrow" });
});

test("profile input: trims, collapses whitespace and strips control characters", () => {
  const r = parseProfileInput("  Aiko \u0000  Tan ", "Hello\r\nworld\u0007");
  assert.deepEqual(r, { ok: true, display_name: "Aiko Tan", biography: "Hello\nworld" });
});

test("profile input: empty biography becomes null; empty name is rejected", () => {
  assert.deepEqual(parseProfileInput("A", "   "), { ok: true, display_name: "A", biography: null });
  assert.equal(parseProfileInput("   ", "x").ok, false);
  assert.equal(parseProfileInput(undefined, undefined).ok, false);
});

test("profile input: enforces length limits at the boundary", () => {
  assert.equal(parseProfileInput("a".repeat(DISPLAY_NAME_MAX), "").ok, true);
  assert.equal(parseProfileInput("a".repeat(DISPLAY_NAME_MAX + 1), "").ok, false);
  assert.equal(parseProfileInput("a", "b".repeat(BIOGRAPHY_MAX)).ok, true);
  assert.equal(parseProfileInput("a", "b".repeat(BIOGRAPHY_MAX + 1)).ok, false);
});
