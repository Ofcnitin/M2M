import { CONTRAST_KEY, MOTION_KEY, THEME_KEY, applyContrastPref, applyMotionPref, applyThemePref, parseContrastPref, parseMotionPref, parseThemePref, type ContrastPref, type MotionPref, type ThemePref } from "./theme";
import { READER_DEFAULTS, READER_SETTINGS_KEY, sanitizeReaderSettings, type ReaderSettings } from "./reader-settings";
import { PREFS_TS_KEY } from "./prefs-events";
import { ACCENT_KEY, ACCENT_VARS_KEY, BRAND_FONT_KEY, accentVars, applyAccentPref, applyBrandFontPref, parseAccent, parseBrandFont } from "./appearance";

/** Cross-device preferences (theme, reduce motion, contrast, accent colour, app-name style, reader layout). Interface sound stays per device on purpose. accent: custom "#rrggbb" or null = default blue; brandFont: style id or null = plain text. */
export type SyncedPrefs = { theme: ThemePref; motion: MotionPref; contrast: ContrastPref; accent: string | null; brandFont: string | null; reader: ReaderSettings };
export type Row = { theme?: unknown; motion?: unknown; contrast?: unknown; accent?: unknown; brand_font?: unknown; reader?: unknown; updated_at?: string | null };
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export const DEFAULT_PREFS: SyncedPrefs = { theme: "system", motion: "system", contrast: "normal", accent: null, brandFont: null, reader: READER_DEFAULTS };

/** Untrusted server row in, valid preferences out (unknown values fall back to defaults). */
export const sanitizePrefs = (r: Row | null | undefined): SyncedPrefs => ({
  theme: parseThemePref(r?.theme), motion: parseMotionPref(r?.motion), contrast: parseContrastPref(r?.contrast), accent: parseAccent(r?.accent), brandFont: parseBrandFont(r?.brand_font), reader: sanitizeReaderSettings(r?.reader),
});
export const samePrefs = (a: SyncedPrefs, b: SyncedPrefs) => a.theme === b.theme && a.motion === b.motion && a.contrast === b.contrast && a.accent === b.accent && a.brandFont === b.brandFont && JSON.stringify(a.reader) === JSON.stringify(b.reader);

export function collectLocal(store: Store): SyncedPrefs {
  let reader: unknown = null; try { const raw = store.getItem(READER_SETTINGS_KEY); reader = raw ? JSON.parse(raw) : null; } catch { reader = null; }
  return sanitizePrefs({ theme: store.getItem(THEME_KEY), motion: store.getItem(MOTION_KEY), contrast: store.getItem(CONTRAST_KEY), accent: store.getItem(ACCENT_KEY), brand_font: store.getItem(BRAND_FONT_KEY), reader });
}

/** Writes remote values into local storage and onto the page. Deliberately does NOT call markPrefsChanged (no ping-pong); stamps the server time instead. */
export function applyPrefs(p: SyncedPrefs, store: Store, doc: Parameters<typeof applyThemePref>[1], serverTime: number): void {
  const put = (k: string, v: string | null) => { if (v === null) store.removeItem(k); else store.setItem(k, v); };
  put(THEME_KEY, p.theme === "system" ? null : p.theme); put(MOTION_KEY, p.motion === "reduce" ? "reduce" : null); put(CONTRAST_KEY, p.contrast === "high" ? "high" : null);
  put(ACCENT_KEY, p.accent); put(ACCENT_VARS_KEY, p.accent ? accentVars(p.accent) : null); put(BRAND_FONT_KEY, p.brandFont);
  store.setItem(READER_SETTINGS_KEY, JSON.stringify(p.reader)); store.setItem(PREFS_TS_KEY, String(serverTime));
  applyThemePref(p.theme, doc); applyMotionPref(p.motion, doc); applyContrastPref(p.contrast, doc); applyAccentPref(p.accent, doc); applyBrandFontPref(p.brandFont, doc);
}

export type SyncAction = "pull" | "push" | "reset" | "none";
/**
 * Decides what a signed-in device does. Clocks are never compared between a device and the server (they can differ by minutes):
 *  - `dirty`   a local change has not reached the server yet -> it wins (push), otherwise the server row is authoritative (pull).
 *  - `foreign` the values on this device were last synced for a DIFFERENT account (shared device): they are never pushed into this
 *              account; this account's row is pulled, or the device is reset to defaults when it has no row yet.
 * When `dirty` is not supplied the older timestamp rule applies (`localTs` 0 = never changed on this device, `remoteTs` 0 = no row).
 */
export function decideSync(o: { localTs: number; remoteTs: number; hasRemote: boolean; local: SyncedPrefs; remote: SyncedPrefs | null; dirty?: boolean; foreign?: boolean }): SyncAction {
  if (!o.hasRemote) {
    if (o.foreign) return samePrefs(o.local, DEFAULT_PREFS) ? "none" : "reset";
    return samePrefs(o.local, DEFAULT_PREFS) ? "none" : "push";   // first sign-in: adopt customisations made before sync existed
  }
  if (o.remote && samePrefs(o.local, o.remote)) return "none";
  if (o.foreign) return "pull";
  if (o.dirty !== undefined) return o.dirty ? "push" : "pull";
  if (o.remoteTs > o.localTs) return "pull";
  if (o.localTs > o.remoteTs) return "push";
  return "none";
}
