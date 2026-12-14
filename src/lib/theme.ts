import { markPrefsChanged } from "./prefs-events";

/** Appearance and accessibility preferences. Stored on the device and synced across devices for signed-in users (prefs-sync.ts). Pure helpers; DOM access lives in the callers. */
export const THEME_KEY = "m2m-theme";
export const MOTION_KEY = "m2m-motion";
export const CONTRAST_KEY = "m2m-contrast";

export type ThemePref = "system" | "light" | "dark";
export type MotionPref = "system" | "reduce";
export type ContrastPref = "normal" | "high";

export const parseThemePref = (v: unknown): ThemePref => (v === "light" || v === "dark" ? v : "system");
export const parseMotionPref = (v: unknown): MotionPref => (v === "reduce" ? "reduce" : "system");
export const parseContrastPref = (v: unknown): ContrastPref => (v === "high" ? "high" : "normal");

/** "system" follows the OS live; an explicit choice always wins. */
export const effectiveTheme = (pref: ThemePref, osDark: boolean): "light" | "dark" =>
  pref === "system" ? (osDark ? "dark" : "light") : pref;

/** Reduced motion applies when the OS asks for it OR the user chose it here. An OS request is never overridden. */
export const motionReduced = (pref: MotionPref, osReduce: boolean): boolean => pref === "reduce" || osReduce;

export type Doc = { documentElement: { dataset: Record<string, string | undefined>; style?: { setProperty(name: string, value: string): void; removeProperty(name: string): unknown } } };

/** "system" removes the attribute so the CSS prefers-color-scheme rule (and live OS changes) take over. */
export function applyThemePref(pref: ThemePref, doc: Doc = document): void {
  const d = doc.documentElement.dataset;
  if (pref === "system") delete d.theme; else d.theme = pref;
}
export function applyMotionPref(pref: MotionPref, doc: Doc = document): void {
  const d = doc.documentElement.dataset;
  if (pref === "reduce") d.motion = "reduce"; else delete d.motion;
}
export function applyContrastPref(pref: ContrastPref, doc: Doc = document): void {
  const d = doc.documentElement.dataset;
  if (pref === "high") d.contrast = "high"; else delete d.contrast;
}

function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string | null): void {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage blocked: applies for this visit only */ }
}

export const readThemePref = (): ThemePref => parseThemePref(read(THEME_KEY));
export const readMotionPref = (): MotionPref => parseMotionPref(read(MOTION_KEY));
export const readContrastPref = (): ContrastPref => parseContrastPref(read(CONTRAST_KEY));

/** Persist + apply + notify (header toggle and Aura palette listen for m2m:theme). */
export function setThemePref(pref: ThemePref): void {
  write(THEME_KEY, pref === "system" ? null : pref);
  applyThemePref(pref);
  window.dispatchEvent(new CustomEvent("m2m:theme", { detail: pref }));
  markPrefsChanged();
}
export function setMotionPref(pref: MotionPref): void {
  write(MOTION_KEY, pref === "reduce" ? "reduce" : null);
  applyMotionPref(pref);
  window.dispatchEvent(new CustomEvent("m2m:motion", { detail: pref }));
  markPrefsChanged();
}
export function setContrastPref(pref: ContrastPref): void {
  write(CONTRAST_KEY, pref === "high" ? "high" : null);
  applyContrastPref(pref);
  markPrefsChanged();
}
