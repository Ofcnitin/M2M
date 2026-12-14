// Dependency-free B2 configuration rules (unit-testable; no AWS SDK import).
export class StorageConfigError extends Error {
  constructor(message: string) { super(message); this.name = "StorageConfigError"; }
}
type Env = Record<string, string | undefined>;
export type StorageBuckets = { publicBucket: string; privateBucket: string; endpoint: string; region: string; publicBaseUrl: string };

export function resolveBuckets(env: Env): StorageBuckets {
  const pub = env.B2_PUBLIC_BUCKET?.trim();
  const priv = env.B2_PRIVATE_BUCKET?.trim();
  const region = env.B2_REGION?.trim();
  const endpoint = env.B2_ENDPOINT?.trim();
  const publicBaseUrl = env.B2_PUBLIC_BASE_URL?.trim();
  if (!pub) throw new StorageConfigError("B2_PUBLIC_BUCKET is not configured.");
  if (!priv) throw new StorageConfigError("B2_PRIVATE_BUCKET is not configured. Restricted media must use a separate private bucket.");
  if (pub === priv) throw new StorageConfigError("B2_PUBLIC_BUCKET and B2_PRIVATE_BUCKET must be different.");
  if (!region || !/^[a-z0-9-]+$/.test(region)) throw new StorageConfigError("B2_REGION is missing or invalid.");
  const expected = `https://s3.${region}.backblazeb2.com`;
  if (!endpoint || endpoint.replace(/\/$/, "") !== expected) throw new StorageConfigError("B2_ENDPOINT must match the configured B2 region endpoint.");
  if (!publicBaseUrl || !/^https:\/\//i.test(publicBaseUrl)) throw new StorageConfigError("B2_PUBLIC_BASE_URL must be an HTTPS public delivery URL.");
  if (!env.B2_APPLICATION_KEY_ID?.trim() || !env.B2_APPLICATION_KEY?.trim()) throw new StorageConfigError("B2 application key credentials are not configured.");
  return { publicBucket: pub, privateBucket: priv, endpoint: expected, region, publicBaseUrl: publicBaseUrl.replace(/\/$/, "") };
}
