import { keyMatchesPrivacy, privacyForRating, type MediaPrivacy } from "./media-keys";

const KNOWN_RATINGS = new Set(["everyone", "teen", "mature"]);

export type PrivacyDecision =
  | { ok: true; privacy: MediaPrivacy }
  | { ok: false; status: 403 | 404 | 409; error: string };

/**
 * Fail-closed privacy decision shared by every upload / replace / re-sign path.
 *  - lookup error, missing row, null or unknown rating => reject (never "public")
 *  - mature while the platform switch is off          => reject
 * `matureEnabled` is only evaluated for mature ratings (it may be a network call).
 */
export async function decideUploadPrivacy(
  input: { lookupFailed: boolean; found: boolean; rating: unknown },
  matureEnabled: () => Promise<boolean>,
): Promise<PrivacyDecision> {
  if (input.lookupFailed) return { ok: false, status: 409, error: "Could not verify this content's rating. Try again." };
  if (!input.found) return { ok: false, status: 404, error: "Not found." };
  if (typeof input.rating !== "string" || !KNOWN_RATINGS.has(input.rating)) {
    return { ok: false, status: 409, error: "Could not verify this content's rating. Upload is unavailable." };
  }
  if (input.rating === "mature" && !(await matureEnabled())) {
    return { ok: false, status: 403, error: "Mature content is disabled platform-wide." };
  }
  return { ok: true, privacy: privacyForRating(input.rating) };
}

/** Every key must match the authoritative privacy class BEFORE anything is signed or deleted. */
export function assertKeysMatchPrivacy(keys: unknown[], privacy: MediaPrivacy): boolean {
  return keys.length > 0 && keys.every((k) => keyMatchesPrivacy(k, privacy));
}
