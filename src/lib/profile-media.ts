/** Avatar/banner rules shared by the sign + commit routes. Keys are bound to the owner id. */
export type ProfileImageKind = "avatar" | "banner";
export const PROFILE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ProfileImageType = (typeof PROFILE_IMAGE_TYPES)[number];
export const PROFILE_IMAGE_MAX_BYTES: Record<ProfileImageKind, number> = { avatar: 2 * 1024 * 1024, banner: 5 * 1024 * 1024 };
const EXT: Record<ProfileImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const profileImageKey = (kind: ProfileImageKind, userId: string, uuid: string, type: ProfileImageType) =>
  `${kind === "avatar" ? "avatars" : "banners"}/${userId}/${uuid}.${EXT[type]}`;

/** True only for a key of this exact kind and owner (mirrors the DB guard in profiles_identity_guard). */
export const isOwnProfileKey = (kind: ProfileImageKind, userId: string, key: unknown): key is string =>
  typeof key === "string" && new RegExp(`^${kind === "avatar" ? "avatars" : "banners"}/${userId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(key);

/** Magic-byte sniff of the first bytes of the stored object. Never trusts the declared Content-Type. */
export function sniffImageType(b: Uint8Array): ProfileImageType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export function validateStoredImage(kind: ProfileImageKind, declared: ProfileImageType, size: number, head: Uint8Array): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "The uploaded file is empty." };
  if (size > PROFILE_IMAGE_MAX_BYTES[kind]) return { ok: false, error: `${kind === "avatar" ? "Avatars" : "Banners"} can be at most ${PROFILE_IMAGE_MAX_BYTES[kind] / 1024 / 1024} MB.` };
  const real = sniffImageType(head);
  if (!real) return { ok: false, error: "That file is not a JPEG, PNG or WebP image." };
  if (real !== declared) return { ok: false, error: "The file contents do not match its type." };
  return { ok: true };
}

/** Social links: https only, known hosts not required, max 6, labels trimmed. */
export function parseSocialLinks(input: unknown): { ok: true; links: Record<string, string> } | { ok: false; error: string } {
  if (input == null || input === "") return { ok: true, links: {} };
  if (typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Invalid links." };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const label = k.trim().slice(0, 24);
    if (!label) continue;
    let u: URL;
    try { u = new URL(String(v).trim()); } catch { return { ok: false, error: `"${label}" is not a valid link.` }; }
    if (u.protocol !== "https:" || u.username || u.password) return { ok: false, error: `"${label}" must be an https:// link.` };
    out[label] = u.toString();
  }
  if (Object.keys(out).length > 6) return { ok: false, error: "You can add at most 6 links." };
  return { ok: true, links: out };
}
