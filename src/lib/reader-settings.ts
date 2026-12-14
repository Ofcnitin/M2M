import { markPrefsChanged } from "./prefs-events";

/** Reader display preferences. Stored on the device and synced for signed-in users (prefs-sync.ts). */
export type ReaderSettings = { width: "narrow" | "medium" | "wide"; bg: "theme" | "dark" | "black" | "white"; gap: boolean; fit: "width" | "screen" };
export const READER_DEFAULTS: ReaderSettings = { width: "medium", bg: "theme", gap: false, fit: "width" };
export const READER_SETTINGS_KEY = "m2m:reader:v1";
export const READER_WIDTH = { narrow: 560, medium: 720, wide: 960 } as const;

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed as readonly unknown[]).includes(v) ? (v as T) : fallback;

/** Untrusted localStorage JSON in, valid settings out. Unknown or malformed values fall back to defaults. */
export function sanitizeReaderSettings(raw: unknown): ReaderSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    width: pick(o.width, ["narrow", "medium", "wide"], READER_DEFAULTS.width),
    bg: pick(o.bg, ["theme", "dark", "black", "white"], READER_DEFAULTS.bg),
    gap: typeof o.gap === "boolean" ? o.gap : READER_DEFAULTS.gap,
    fit: pick(o.fit, ["width", "screen"], READER_DEFAULTS.fit),
  };
}

export function loadReaderSettings(): ReaderSettings {
  try { const raw = localStorage.getItem(READER_SETTINGS_KEY); return sanitizeReaderSettings(raw ? JSON.parse(raw) : null); } catch { return READER_DEFAULTS; }
}
export function saveReaderSettings(s: ReaderSettings): void {
  try { localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  markPrefsChanged();
}
