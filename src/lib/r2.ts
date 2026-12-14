import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isRestrictedKey, keyMatchesPrivacy, type MediaPrivacy } from "./media-keys";

import { StorageConfigError, resolveBuckets } from "./storage-config";
export { StorageConfigError, resolveBuckets };

// Lazy: importing this module (e.g. during `next build`) never needs credentials.
let client: S3Client | null = null;
const r2 = (): S3Client => {
  if (client) return client;
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new StorageConfigError("R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must all be set.");
  }
  client = new S3Client({ region: "auto", endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY } });
  return client;
};

/** Both getters validate BOTH buckets (mandatory + distinct) on every call; no defaults, no fallback. */
export const publicBucket = () => resolveBuckets(process.env).publicBucket;
export const privateBucket = () => resolveBuckets(process.env).privateBucket;

/** Bucket selection by PRIVACY (from the DB rating). Private never falls back to public. */
export const bucketForPrivacy = (privacy: MediaPrivacy) => (privacy === "private" ? privateBucket() : publicBucket());

/**
 * LEGACY prefix-based bucket selection, for keys whose owning row is already gone
 * (best-effort deletes / cleanup). restricted/ always resolves to the mandatory private
 * bucket, so this can never publish or delete restricted media in the public bucket.
 */
export const bucketForKey = (key: string) => (isRestrictedKey(key) ? privateBucket() : publicBucket());

const clampExpiry = (expiresInSeconds: number) => Math.min(Math.max(expiresInSeconds, 30), 300);

/**
 * Short-lived, single-object, content-type-bound upload URL. Credentials never reach the
 * browser. The key's restricted/ prefix MUST agree with the privacy derived from the DB
 * rating; a mismatch is rejected instead of signing into the wrong bucket.
 */
export const signUploadForPrivacy = (key: string, contentType: string, privacy: MediaPrivacy) => {
  if (!keyMatchesPrivacy(key, privacy)) {
    throw new Error("storage key does not match the privacy required by the series content rating");
  }
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key, ContentType: contentType }), { expiresIn: 600 });
};

// Backwards-compatible wrapper: privacy defaults to the key prefix (restricted/ => private).
// Prefer signUploadForPrivacy() with a DB-rating-derived privacy at new call sites.
export const signUpload = (key: string, contentType: string, privacy?: MediaPrivacy) =>
  signUploadForPrivacy(key, contentType, privacy ?? (isRestrictedKey(key) ? "private" : "public"));

/**
 * Short-lived signed GET, issued only after the /api/media or /api/cover gate has
 * authenticated the user and verified mature eligibility server-side. Maximum 5 minutes.
 * Privacy is MANDATORY and must be derived from the DB content rating at the call site —
 * there is deliberately no prefix-based default, so a mature asset can never be signed
 * out of the public bucket.
 */
export const signDownloadForPrivacy = (key: string, privacy: MediaPrivacy, expiresInSeconds = 300) => {
  if (!keyMatchesPrivacy(key, privacy)) {
    throw new Error("storage key does not match the privacy required by the series content rating");
  }
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key }), { expiresIn: clampExpiry(expiresInSeconds) });
};

export const signDownload = (key: string, privacy: MediaPrivacy, expiresInSeconds = 300) =>
  signDownloadForPrivacy(key, privacy, expiresInSeconds);

// Privacy-aware delete. Best effort: any failure (including missing config) only leaves an orphan for the scanner.
export const deleteObjectForPrivacy = async (key: string, privacy: MediaPrivacy): Promise<void> => {
  try { await r2().send(new DeleteObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key })); } catch { /* orphan scanner */ }
};

// Backwards-compatible wrapper: bucket from the key prefix (restricted/ => private bucket).
export const deleteObject = (key: string, privacy?: MediaPrivacy): Promise<void> =>
  deleteObjectForPrivacy(key, privacy ?? (isRestrictedKey(key) ? "private" : "public"));

/**
 * Profile images (avatars/banners) live in the PUBLIC bucket under avatars/<uid>/ and banners/<uid>/.
 * They are never mature-gated, so profile images must pass the same community guidelines as any public media.
 */
export const signProfileImageUpload = (key: string, contentType: string, contentLength: number) =>
  getSignedUrl(r2(), new PutObjectCommand({ Bucket: publicBucket(), Key: key, ContentType: contentType, ContentLength: contentLength, CacheControl: "public, max-age=31536000, immutable" }), { expiresIn: 300 });

/** Size + first bytes of a stored public object, for server-side content validation before it is attached to a profile. */
export async function inspectPublicObject(key: string, bytes = 16): Promise<{ size: number; head: Uint8Array } | null> {
  try {
    const bucket = publicBucket();
    const meta = await r2().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    const obj = await r2().send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    const head = obj.Body ? await obj.Body.transformToByteArray() : new Uint8Array();
    return { size: Number(meta.ContentLength ?? 0), head };
  } catch { return null; }
}

export const deletePublicObject = async (key: string): Promise<void> => {
  try { await r2().send(new DeleteObjectCommand({ Bucket: publicBucket(), Key: key })); } catch { /* orphan scanner */ }
};

/** Support attachments: private bucket only, keys under restricted/support/. Never publicly reachable. */
export const signSupportUpload = (key: string, contentType: string, contentLength: number) => {
  if (!keyMatchesPrivacy(key, "private")) throw new Error("support attachments must use a restricted/ key");
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket: privateBucket(), Key: key, ContentType: contentType, ContentLength: contentLength }), { expiresIn: 300 });
};
export async function inspectPrivateObject(key: string, bytes = 16): Promise<{ size: number; head: Uint8Array } | null> {
  if (!keyMatchesPrivacy(key, "private")) return null;
  try {
    const bucket = privateBucket();
    const meta = await r2().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    const obj = await r2().send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return { size: Number(meta.ContentLength ?? 0), head: obj.Body ? await obj.Body.transformToByteArray() : new Uint8Array() };
  } catch { return null; }
}
export const deletePrivateObject = async (key: string): Promise<void> => {
  if (!keyMatchesPrivacy(key, "private")) return;
  try { await r2().send(new DeleteObjectCommand({ Bucket: privateBucket(), Key: key })); } catch { /* orphan scanner */ }
};
/** 60-second signed GET. Images render inline; everything else is forced to download with the stored content type. */
export const signSupportDownload = (key: string, fileName: string, contentType: string, inline: boolean) => {
  if (!keyMatchesPrivacy(key, "private")) throw new Error("support attachments must use a restricted/ key");
  const safe = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "file";
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: privateBucket(), Key: key, ResponseContentType: contentType,
    ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename="${safe}"` }), { expiresIn: 60 });
};
