/** Validation for self-service profile edits. The database still enforces ownership via RLS. */
export const DISPLAY_NAME_MAX = 50;
export const BIOGRAPHY_MAX = 500;

export type ProfileInputResult = { ok: true; display_name: string; biography: string | null } | { ok: false; error: string };

// Control characters (except tab/newline in the biography) have no place in names or bios.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function parseProfileInput(displayName: unknown, biography: unknown): ProfileInputResult {
  const name = String(displayName ?? "").replace(CONTROL, "").replace(/\s+/g, " ").trim();
  if (name.length < 1) return { ok: false, error: "Display name is required." };
  if (name.length > DISPLAY_NAME_MAX) return { ok: false, error: `Display name must be ${DISPLAY_NAME_MAX} characters or fewer.` };
  const bio = String(biography ?? "").replace(/\r\n/g, "\n").replace(CONTROL, "").trim();
  if (bio.length > BIOGRAPHY_MAX) return { ok: false, error: `Biography must be ${BIOGRAPHY_MAX} characters or fewer.` };
  return { ok: true, display_name: name, biography: bio.length ? bio : null };
}
