// Pure helpers for the processor Worker. No R2/Supabase imports, so they are unit
// tested directly (workers/processor/test/processor.test.ts).

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Chapter page key: [restricted/]<seriesId>/<chapterId>/<uuid>.(jpg|png|webp) */
export const CHAPTER_KEY = new RegExp(`^(?:restricted/)?(${UUID})/(${UUID})/${UUID}\\.(jpg|png|webp)$`);
/** Cover key: [restricted/]<seriesId>/cover/<uuid>.(jpg|png|webp) */
export const COVER_KEY = new RegExp(`^(?:restricted/)?(${UUID})/cover/${UUID}\\.(jpg|png|webp)$`);

export type AssetKind = "chapter" | "cover" | "unexpected";

export function classifyKey(key: string): AssetKind {
  if (COVER_KEY.test(key)) return "cover";
  if (CHAPTER_KEY.test(key)) return "chapter";
  return "unexpected";
}

/**
 * Bucket kind implied by the key alone. Used only where the owning row's DB rating is
 * unavailable (cleanup of already-deleted rows). Normal processing resolves the bucket
 * from the series' content_rating instead.
 */
export function bucketKindForKey(key: string): "public" | "private" {
  return key.startsWith("restricted/") ? "private" : "public";
}

/** The <seriesId> segment of a key, with the restricted/ prefix removed. */
export function seriesIdFromKey(key: string): string | null {
  const m = CHAPTER_KEY.exec(key) ?? COVER_KEY.exec(key);
  return m ? m[1] : null;
}

/** Supabase/HTTP statuses worth retrying; everything else is a permanent failure. */
export function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 429 || status === 408;
}

/** Exponential backoff (seconds), bounded like the queue consumer. */
export function retryDelaySeconds(attempts: number): number {
  return Math.min(300, 5 * 2 ** Math.min(Math.max(attempts, 0), 6));
}
