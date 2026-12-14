import { markPrefsChanged } from "./prefs-events";
import type { Doc } from "./theme";

/**
 * Accent colour + app-name style (Settings → Appearance). Pure helpers; DOM access happens in the callers.
 * Stored on the device and synced for signed-in users (prefs-sync.ts, table user_preferences).
 */
export const ACCENT_KEY = "m2m-accent";            // "#rrggbb", absent = the default light blue
export const ACCENT_VARS_KEY = "m2m-accent-vars";  // the six derived colours, read by the inline init script in layout.tsx (no flash on load)
export const BRAND_FONT_KEY = "m2m-brand-font";    // "1".."6", absent = plain text

/** The app's built-in light blue. Choosing it clears the override, so the stylesheet's own blue (and dark variant) apply unchanged. */
export const DEFAULT_ACCENT = "#7fb6f0";
export const ACCENT_PRESETS: readonly { id: string; label: string; hex: string }[] = [
  { id: "light-blue", label: "Light blue (default)", hex: DEFAULT_ACCENT },
  { id: "red", label: "Red", hex: "#e5534b" },
  { id: "orange", label: "Orange", hex: "#f0883e" },
  { id: "yellow", label: "Yellow", hex: "#f2c94c" },
  { id: "green", label: "Green", hex: "#4caf7a" },
  { id: "teal", label: "Teal", hex: "#2fb5b0" },
  { id: "purple", label: "Purple", hex: "#9b72e0" },
  { id: "pink", label: "Pink", hex: "#ec7fb3" },
];

// ───────────── colour maths ─────────────
type Rgb = { r: number; g: number; b: number };
type Hsl = { h: number; s: number; l: number };

/** "#abc", "abc", "#AABBCC" or "aabbcc" -> "#aabbcc"; anything else -> null. */
export function normalizeHex(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let s = input.trim().toLowerCase();
  if (s.startsWith("#")) s = s.slice(1);
  if (/^[0-9a-f]{3}$/.test(s)) s = s.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}
const toRgb = (hex: string): Rgb => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const toHex = (c: Rgb) => "#" + [c.r, c.g, c.b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

export function luminance(hex: string): number {
  const { r, g, b } = toRgb(hex);
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** WCAG contrast ratio, 1..21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function toHsl(hex: string): Hsl {
  const { r, g, b } = toRgb(hex); const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}
function fromHsl({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}
const mix = (a: string, b: string, t: number) => { const A = toRgb(a), B = toRgb(b); return toHex({ r: A.r * (1 - t) + B.r * t, g: A.g * (1 - t) + B.g * t, b: A.b * (1 - t) + B.b * t }); };

/** Moves lightness (same hue and saturation) in 1% steps until `ok` holds; the extremes (black/white) always satisfy the checks used below. */
function adjust(hex: string, ok: (h: string) => boolean, dir: 1 | -1): string {
  const hsl = toHsl(hex); let cur = hex;
  for (let i = 0; i < 100 && !ok(cur); i++) { hsl.l = Math.min(1, Math.max(0, hsl.l + dir * 0.01)); cur = fromHsl(hsl); }
  return cur;
}
/** Keeps a fill inside a luminance band: light enough for black text, dark enough to stay a visible colour. */
const band = (hex: string, lo: number, hi: number) => luminance(hex) < lo ? adjust(hex, (h) => luminance(h) >= lo, 1) : luminance(hex) > hi ? adjust(hex, (h) => luminance(h) <= hi, -1) : hex;

// The page surfaces the accent has to stay readable on (kept in step with globals.css).
const LIGHT_BG = "#e8eef6", DARK_BG = "#15181d";
export type AccentTheme = { blue: string; wash: string; ink: string };
/**
 * One chosen colour -> the three variables the stylesheet uses, for each theme:
 *  blue = fills (buttons, sliders; black/white text sits on them), wash = soft tint, ink = text and outlines (>= 4.5:1 on the page background).
 */
export function deriveAccent(hex: string): { light: AccentTheme; dark: AccentTheme } {
  const fillL = band(hex, 0.25, 0.55), fillD = band(hex, 0.15, 0.38);
  return {
    light: { blue: fillL, wash: mix(fillL, "#ffffff", 0.7), ink: adjust(fillL, (h) => contrast(h, LIGHT_BG) >= 4.5, -1) },
    dark: { blue: fillD, wash: mix(fillD, DARK_BG, 0.85), ink: adjust(fillD, (h) => contrast(h, DARK_BG) >= 4.5, 1) },
  };
}
/** Six colours joined by "|": light blue, wash, ink, then dark blue, wash, ink. Stored so the init script can apply them before first paint. */
export function accentVars(hex: string): string {
  const d = deriveAccent(hex);
  return [d.light.blue, d.light.wash, d.light.ink, d.dark.blue, d.dark.wash, d.dark.ink].join("|");
}
export const ACCENT_VAR_NAMES = ["--u-blue-l", "--u-wash-l", "--u-ink-l", "--u-blue-d", "--u-wash-d", "--u-ink-d"] as const;

// ───────────── accent preference ─────────────
/** Untrusted value in -> a valid custom accent, or null (= default blue). The default blue itself is stored as null. */
export function parseAccent(v: unknown): string | null {
  const hex = normalizeHex(v);
  return hex && hex !== DEFAULT_ACCENT ? hex : null;
}
export function applyAccentPref(hex: string | null, doc: Doc = document): void {
  const el = doc.documentElement;
  if (!hex) { delete el.dataset.accent; for (const n of ACCENT_VAR_NAMES) el.style?.removeProperty(n); return; }
  const v = accentVars(hex).split("|");
  ACCENT_VAR_NAMES.forEach((n, i) => el.style?.setProperty(n, v[i]));
  el.dataset.accent = "custom";
}

// ───────────── app-name style ─────────────
/**
 * Styles for the "M2M" name in the header. These use system font stacks so the app
 * does not redistribute third-party font files. Plain text remains the default.
 */
export const BRAND_FONTS: readonly { id: string; label: string; family: string }[] = [
  { id: "1", label: "Style 1", family: "Georgia, serif" },
  { id: "2", label: "Style 2", family: "Trebuchet MS, Arial, sans-serif" },
  { id: "3", label: "Style 3", family: "Comic Sans MS, cursive" },
  { id: "4", label: "Style 4", family: "Courier New, monospace" },
  { id: "5", label: "Style 5", family: "Palatino Linotype, Palatino, serif" },
  { id: "6", label: "Style 6", family: "Brush Script MT, cursive" },
];
export const parseBrandFont = (v: unknown): string | null => (typeof v === "string" && BRAND_FONTS.some((f) => f.id === v) ? v : null);
export function applyBrandFontPref(id: string | null, doc: Doc = document): void {
  const d = doc.documentElement.dataset;
  if (id) d.brandFont = id; else delete d.brandFont;
}

// ───────────── device storage ─────────────
function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string | null): void {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage blocked: applies for this visit only */ }
}
export const readAccentPref = (): string | null => parseAccent(read(ACCENT_KEY));
export const readBrandFontPref = (): string | null => parseBrandFont(read(BRAND_FONT_KEY));

/** Persist + apply + notify (Settings controls listen for m2m:accent) + queue a sync. */
export function setAccentPref(hex: string | null): void {
  const v = parseAccent(hex);
  write(ACCENT_KEY, v); write(ACCENT_VARS_KEY, v ? accentVars(v) : null);
  applyAccentPref(v);
  window.dispatchEvent(new Event("m2m:accent"));
  markPrefsChanged();
}
export function setBrandFontPref(id: string | null): void {
  const v = parseBrandFont(id);
  write(BRAND_FONT_KEY, v);
  applyBrandFontPref(v);
  window.dispatchEvent(new Event("m2m:brandfont"));
  markPrefsChanged();
}
