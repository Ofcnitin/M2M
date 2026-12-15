import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isRestrictedKey, keyMatchesPrivacy, type MediaPrivacy } from "./media-keys";
import { StorageConfigError, resolveBuckets } from "./storage-config";
export { StorageConfigError, resolveBuckets };

// Historical module path retained so all existing callers switch atomically.
let client: S3Client | null = null;
const config = () => resolveBuckets(process.env);
const b2 = (): S3Client => {
  if (client) return client;
  const c = config();
  client = new S3Client({
    region: c.region,
    endpoint: c.endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.B2_APPLICATION_KEY_ID!, secretAccessKey: process.env.B2_APPLICATION_KEY! },
  });
  return client;
};
export const publicBucket = () => config().publicBucket;
export const privateBucket = () => config().privateBucket;
export const bucketForPrivacy = (privacy: MediaPrivacy) => privacy === "private" ? privateBucket() : publicBucket();
export const bucketForKey = (key: string) => isRestrictedKey(key) ? privateBucket() : publicBucket();
const clampExpiry = (n: number) => Math.min(Math.max(n, 30), 300);

export const signUploadForPrivacy = (key: string, contentType: string, privacy: MediaPrivacy) => {
  if (!keyMatchesPrivacy(key, privacy)) throw new Error("storage key does not match the privacy required by the series content rating");
  return getSignedUrl(b2(), new PutObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key, ContentType: contentType }), { expiresIn: 600 });
};
export const signUpload = (key: string, contentType: string, privacy?: MediaPrivacy) =>
  signUploadForPrivacy(key, contentType, privacy ?? (isRestrictedKey(key) ? "private" : "public"));
export const signDownloadForPrivacy = (key: string, privacy: MediaPrivacy, expiresInSeconds = 300) => {
  if (!keyMatchesPrivacy(key, privacy)) throw new Error("storage key does not match the privacy required by the series content rating");
  return getSignedUrl(b2(), new GetObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key }), { expiresIn: clampExpiry(expiresInSeconds) });
};
export const signDownload = signDownloadForPrivacy;

// Deletes are best effort; durable cleanup jobs and reconciliation must retry failures.
export const deleteObjectForPrivacy = async (key: string, privacy: MediaPrivacy): Promise<void> => {
  try { await b2().send(new DeleteObjectCommand({ Bucket: bucketForPrivacy(privacy), Key: key })); } catch { /* cleanup worker retries */ }
};
export const deleteObject = (key: string, privacy?: MediaPrivacy): Promise<void> =>
  deleteObjectForPrivacy(key, privacy ?? (isRestrictedKey(key) ? "private" : "public"));

export const signProfileImageUpload = (key: string, contentType: string, contentLength: number) =>
  getSignedUrl(b2(), new PutObjectCommand({ Bucket: publicBucket(), Key: key, ContentType: contentType, ContentLength: contentLength, CacheControl: "public, max-age=31536000, immutable" }), { expiresIn: 300 });
export async function inspectPublicObject(key: string, bytes = 16): Promise<{ size: number; head: Uint8Array } | null> {
  try {
    const Bucket = publicBucket();
    const meta = await b2().send(new HeadObjectCommand({ Bucket, Key: key }));
    const obj = await b2().send(new GetObjectCommand({ Bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return { size: Number(meta.ContentLength ?? 0), head: obj.Body ? await obj.Body.transformToByteArray() : new Uint8Array() };
  } catch { return null; }
}
export const deletePublicObject = async (key: string): Promise<void> => {
  try { await b2().send(new DeleteObjectCommand({ Bucket: publicBucket(), Key: key })); } catch { /* cleanup worker retries */ }
};
export const signSupportUpload = (key: string, contentType: string, contentLength: number) => {
  if (!keyMatchesPrivacy(key, "private")) throw new Error("support attachments must use a restricted/ key");
  return getSignedUrl(b2(), new PutObjectCommand({ Bucket: privateBucket(), Key: key, ContentType: contentType, ContentLength: contentLength }), { expiresIn: 300 });
};
export async function inspectPrivateObject(key: string, bytes = 16): Promise<{ size: number; head: Uint8Array } | null> {
  if (!keyMatchesPrivacy(key, "private")) return null;
  try {
    const Bucket = privateBucket();
    const meta = await b2().send(new HeadObjectCommand({ Bucket, Key: key }));
    const obj = await b2().send(new GetObjectCommand({ Bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return { size: Number(meta.ContentLength ?? 0), head: obj.Body ? await obj.Body.transformToByteArray() : new Uint8Array() };
  } catch { return null; }
}
export const deletePrivateObject = async (key: string): Promise<void> => {
  if (!keyMatchesPrivacy(key, "private")) return;
  try { await b2().send(new DeleteObjectCommand({ Bucket: privateBucket(), Key: key })); } catch { /* cleanup worker retries */ }
};
export const signSupportDownload = (key: string, fileName: string, contentType: string, inline: boolean) => {
  if (!keyMatchesPrivacy(key, "private")) throw new Error("support attachments must use a restricted/ key");
  const safe = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "file";
  return getSignedUrl(b2(), new GetObjectCommand({ Bucket: privateBucket(), Key: key, ResponseContentType: contentType,
    ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename="${safe}"` }), { expiresIn: 60 });
};
