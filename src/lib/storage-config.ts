// Dependency-free storage configuration rules (unit-testable; no AWS SDK import).
/** Thrown for missing/inconsistent storage configuration. Callers map it to HTTP 503; there is NO fallback. */
export class StorageConfigError extends Error {
  constructor(message: string) { super(message); this.name = "StorageConfigError"; }
}

type Env = Record<string, string | undefined>;

/** Both buckets are mandatory and must differ: equal names would silently expose restricted media. */
export function resolveBuckets(env: Env): { publicBucket: string; privateBucket: string } {
  const pub = env.R2_BUCKET?.trim();
  const priv = env.R2_PRIVATE_BUCKET?.trim();
  if (!pub) throw new StorageConfigError("R2_BUCKET is not configured.");
  if (!priv) throw new StorageConfigError("R2_PRIVATE_BUCKET is not configured. Restricted (mature) media must never be stored in or served from the public bucket.");
  if (pub === priv) throw new StorageConfigError("R2_PRIVATE_BUCKET must be a different bucket from R2_BUCKET.");
  return { publicBucket: pub, privateBucket: priv };
}
