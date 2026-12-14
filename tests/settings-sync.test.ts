import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PREFS, applyPrefs, collectLocal, decideSync, samePrefs, sanitizePrefs } from "../src/lib/prefs-sync";
import { validateNewPassword } from "../src/lib/password";
import { describeUserAgent, maskIp } from "../src/lib/sessions";
import { GRACE_DAYS, daysLeft, deletionConfirmed } from "../src/lib/account-deletion";

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const doc = () => ({ documentElement: { dataset: {} as Record<string, string | undefined> } });

test("prefs: sanitising untrusted rows falls back to defaults", () => {
  assert.deepEqual(sanitizePrefs(null), DEFAULT_PREFS);
  const p = sanitizePrefs({ theme: "neon", motion: "reduce", contrast: "high", reader: { width: "wide", gap: "yes", bg: "black" } });
  assert.equal(p.accent, null); assert.equal(p.brandFont, null);
  assert.equal(p.theme, "system"); assert.equal(p.motion, "reduce"); assert.equal(p.contrast, "high"); assert.equal(p.reader.width, "wide"); assert.equal(p.reader.gap, false); assert.equal(p.reader.bg, "black");
});
test("prefs: collect from storage and apply to storage + document without stamping a local change", () => {
  const s = new Mem(); const d = doc();
  applyPrefs({ theme: "dark", motion: "reduce", contrast: "high", accent: "#e5534b", brandFont: "3", reader: { width: "narrow", bg: "white", gap: true, fit: "screen" } }, s, d, 1700000000000);
  assert.equal(s.getItem("m2m-theme"), "dark"); assert.equal(d.documentElement.dataset.theme, "dark"); assert.equal(d.documentElement.dataset.motion, "reduce"); assert.equal(d.documentElement.dataset.contrast, "high");
  assert.equal(s.getItem("m2m-prefs-updated"), "1700000000000");                                   // server time, so the next compare is a no-op
  assert.equal(s.getItem("m2m-accent"), "#e5534b"); assert.equal(d.documentElement.dataset.accent, "custom"); assert.equal(d.documentElement.dataset.brandFont, "3"); assert.match(s.getItem("m2m-accent-vars") ?? "", /^(#[0-9a-f]{6}\|){5}#[0-9a-f]{6}$/);
  assert.deepEqual(collectLocal(s), { theme: "dark", motion: "reduce", contrast: "high", accent: "#e5534b", brandFont: "3", reader: { width: "narrow", bg: "white", gap: true, fit: "screen" } });
  applyPrefs(DEFAULT_PREFS, s, d, 1); assert.equal(s.getItem("m2m-theme"), null); assert.equal(d.documentElement.dataset.theme, undefined);   // "system" clears the override
  assert.equal(s.getItem("m2m-accent"), null); assert.equal(s.getItem("m2m-accent-vars"), null); assert.equal(s.getItem("m2m-brand-font"), null); assert.equal(d.documentElement.dataset.accent, undefined); assert.equal(d.documentElement.dataset.brandFont, undefined);
  assert.ok(samePrefs(collectLocal(s), DEFAULT_PREFS));
});
test("prefs: last-write-wins decisions", () => {
  const dark = { ...DEFAULT_PREFS, theme: "dark" as const };
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: DEFAULT_PREFS, remote: null }), "none");
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: dark, remote: null }), "push");           // customised before sync existed
  assert.equal(decideSync({ localTs: 0, remoteTs: 500, hasRemote: true, local: DEFAULT_PREFS, remote: dark }), "pull"); // new device
  assert.equal(decideSync({ localTs: 900, remoteTs: 500, hasRemote: true, local: dark, remote: DEFAULT_PREFS }), "push");
  assert.equal(decideSync({ localTs: 100, remoteTs: 500, hasRemote: true, local: DEFAULT_PREFS, remote: dark }), "pull");
  assert.equal(decideSync({ localTs: 900, remoteTs: 500, hasRemote: true, local: dark, remote: dark }), "none");        // identical: nothing to do
  assert.equal(decideSync({ localTs: 500, remoteTs: 500, hasRemote: true, local: DEFAULT_PREFS, remote: dark }), "none");
});

test("prefs: accent and app-name style are validated, synced and drive the sync decision", () => {
  const p = sanitizePrefs({ accent: "#E5534B", brand_font: "6" }); assert.equal(p.accent, "#e5534b"); assert.equal(p.brandFont, "6");
  const bad = sanitizePrefs({ accent: "red; x", brand_font: "99" }); assert.equal(bad.accent, null); assert.equal(bad.brandFont, null);
  assert.equal(sanitizePrefs({ accent: "#7fb6f0" }).accent, null);                       // the default blue is "no override"
  const red = { ...DEFAULT_PREFS, accent: "#e5534b" }, style2 = { ...DEFAULT_PREFS, brandFont: "2" };
  assert.ok(!samePrefs(red, DEFAULT_PREFS)); assert.ok(!samePrefs(style2, DEFAULT_PREFS)); assert.ok(samePrefs(red, { ...red }));
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: red, remote: null }), "push");      // customised before sign-in: adopted
  assert.equal(decideSync({ localTs: 0, remoteTs: 500, hasRemote: true, local: DEFAULT_PREFS, remote: style2 }), "pull");   // new device gets the account's style
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: red, remote: null, foreign: true }), "reset");   // another account's colour is never pushed
});

test("password: policy", () => {
  const ok = (p: string, extra = {}) => validateNewPassword({ password: p, current: "OldPassw0rd!", email: "nick.kumar@example.com", username: "ofcnitin", ...extra }).ok;
  assert.equal(ok("correct horse battery"), true); assert.equal(ok("Xk9#mPq2vL"), true);
  for (const bad of ["short1", "        ", "aaaaaaaaaa", "password123", "OldPassw0rd!", "my-nick.kumar-pass", "OFCNITIN-2026!", "x".repeat(73)]) assert.equal(ok(bad), false, bad);
  assert.equal(validateNewPassword({ password: null }).ok, false); assert.equal(ok("é".repeat(40)), false);   // 80 bytes > 72
});
test("sessions: device description and IP masking", () => {
  assert.equal(describeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"), "Chrome on Windows");
  assert.equal(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0"), "Edge on Windows");
  assert.equal(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"), "Safari on iOS");
  assert.equal(describeUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"), "Chrome on Android");
  assert.equal(describeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:121.0) Gecko/20100101 Firefox/121.0"), "Firefox on macOS");
  assert.equal(describeUserAgent(null), "Unknown device"); assert.equal(describeUserAgent("curl/8"), "Browser");
  assert.equal(maskIp("203.0.113.77"), "203.0.x.x"); assert.equal(maskIp("2001:db8:85a3::8a2e"), "2001:db8::"); assert.equal(maskIp("garbage"), ""); assert.equal(maskIp(null), "");
});
test("account deletion: confirmations and countdown", () => {
  assert.equal(GRACE_DAYS, 14);
  assert.equal(deletionConfirmed({ typed: "@OfcNitin ", username: "ofcnitin", acknowledged: "on" }).ok, true);
  assert.equal(deletionConfirmed({ typed: "ofc", username: "ofcnitin", acknowledged: "on" }).ok, false);
  assert.equal(deletionConfirmed({ typed: "ofcnitin", username: "ofcnitin", acknowledged: undefined }).ok, false);
  assert.equal(deletionConfirmed({ typed: "x", username: null, acknowledged: "on" }).ok, false);
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(daysLeft("2026-12-15T00:00:00Z", now), 14); assert.equal(daysLeft("2026-12-01T12:00:00Z", now), 1); assert.equal(daysLeft("2026-11-01T00:00:00Z", now), 0);
});

test("prefs: an unsynced local change wins and a clean device follows the server, whatever the clocks say", () => {
  const dark = { ...DEFAULT_PREFS, theme: "dark" as const }, hi = { ...DEFAULT_PREFS, contrast: "high" as const };
  // device clock 10 minutes SLOW (localTs far below remoteTs) but the change is genuinely newer and unsynced: it still wins
  assert.equal(decideSync({ localTs: 1_000, remoteTs: 600_000, hasRemote: true, local: dark, remote: hi, dirty: true }), "push");
  // device clock 10 minutes FAST but nothing is pending: the server row is applied, the stale-looking timestamp is irrelevant
  assert.equal(decideSync({ localTs: 600_000, remoteTs: 1_000, hasRemote: true, local: dark, remote: hi, dirty: false }), "pull");
  assert.equal(decideSync({ localTs: 5, remoteTs: 5, hasRemote: true, local: dark, remote: dark, dirty: true }), "none");   // identical: nothing to send
});
test("prefs: values left on a shared device by another account are never pushed into this account", () => {
  const dark = { ...DEFAULT_PREFS, theme: "dark" as const }, hi = { ...DEFAULT_PREFS, contrast: "high" as const };
  assert.equal(decideSync({ localTs: 9_999, remoteTs: 1, hasRemote: true, local: dark, remote: hi, dirty: true, foreign: true }), "pull");   // even with a pending change from the other account
  assert.equal(decideSync({ localTs: 9_999, remoteTs: 0, hasRemote: false, local: dark, remote: null, dirty: true, foreign: true }), "reset");  // new account starts from defaults
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: DEFAULT_PREFS, remote: null, foreign: true }), "none");
  assert.equal(decideSync({ localTs: 0, remoteTs: 0, hasRemote: false, local: dark, remote: null, dirty: false, foreign: false }), "push");   // own earlier signed-out choices are still adopted
});
