/** Stamps a local change of a synced preference and tells the sync component. No imports (used by theme.ts and reader-settings.ts). */
export const PREFS_TS_KEY = "m2m-prefs-updated";    // time of the last local change, or the server's updated_at after a sync (informational)
export const PREFS_DIRTY_KEY = "m2m-prefs-dirty";   // present while a local change has not reached the server yet (decides push vs pull; no clock comparison)
export const PREFS_OWNER_KEY = "m2m-prefs-owner";   // id of the account whose preferences this device currently holds (absent = nobody)
export function markPrefsChanged(): void {
  const now = String(Date.now());
  try { localStorage.setItem(PREFS_TS_KEY, now); localStorage.setItem(PREFS_DIRTY_KEY, now); } catch { /* storage blocked */ }
  try { if (typeof window !== "undefined") window.dispatchEvent(new Event("m2m:prefs-changed")); } catch { /* no window (tests) */ }
}
