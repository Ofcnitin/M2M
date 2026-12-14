// Validates each uploaded image (signature, dimensions, size) and records the result. Trusted: uses the service key.
import { inspect } from "./image";
import { CHAPTER_KEY, COVER_KEY, classifyKey, isRetryableStatus, retryDelaySeconds } from "./policy";

export interface Env { MEDIA: R2Bucket; MEDIA_PRIVATE: R2Bucket; SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string }
// SEC-007: restricted (mature) objects live in the SEPARATE private bucket (MEDIA_PRIVATE).
// The binding is mandatory: there is no fallback to MEDIA, because a missing binding must
// never result in restricted media being read from, or written to, the public bucket.
// configure object-create notifications on BOTH buckets (see wrangler.toml).
// A configuration error is NOT a property of the message: it is retried (and finally dead-lettered)
// rather than acknowledged, so no upload is silently dropped while the Worker is misconfigured.
class Retryable extends Error {}
export class ConfigError extends Retryable {}
const privateBucketFor = (env: Env): R2Bucket => {
  if (!env.MEDIA_PRIVATE) {
    throw new ConfigError("MEDIA_PRIVATE binding is missing: refusing to process restricted media through the public bucket");
  }
  return env.MEDIA_PRIVATE;
};
export function assertEnv(env: Env) {
  const missing = (["MEDIA", "MEDIA_PRIVATE", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"] as const).filter((k) => !env[k]);
  if (missing.length) throw new ConfigError(`Worker misconfigured, missing: ${missing.join(", ")}`);
  if (/YOUR-PROJECT|example\.supabase/i.test(env.SUPABASE_URL)) throw new ConfigError("SUPABASE_URL is still a placeholder");
}
// Prefix-only selection, used ONLY where no DB rating can be determined (cleanup of objects
// whose rows are already gone, and the previous cover of a series being reprocessed).
const bucketFor = (env: Env, key: string): R2Bucket => (key.startsWith("restricted/") ? privateBucketFor(env) : env.MEDIA);
type Msg = { action: string; object: { key: string; size: number } };

const CHAPTER_MAX = 15 * 1024 * 1024, COVER_MAX = 8 * 1024 * 1024;
const MAX_PIXELS = 80_000_000;
const HEAD = 256 * 1024, HEAD_MAX = 4 * 1024 * 1024; // widen the header read for images with large metadata, but stay bounded

// Permanent = the input is bad or the request can never succeed; the message is acknowledged. Anything else is retried.
const rest = (env: Env, path: string, init: RequestInit = {}) =>
  fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json", ...init.headers } });

// Every Supabase call goes through here: a non-2xx response throws, so a failed state update is never treated as success.
async function db<T = unknown>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try { res = await rest(env, path, init); } catch (e) { throw new Retryable(`supabase unreachable: ${e}`); }
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 300);
    const msg = `supabase ${init.method ?? "GET"} ${path.split("?")[0]} -> ${res.status} ${body}`;
    if (isRetryableStatus(res.status)) throw new Retryable(msg);
    throw new Error(msg);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// ── Rating-driven bucket resolution (v8 privacy fix) ──────────────────────────
// Privacy is decided by the owning series' content_rating fetched from Supabase, NOT by
// the key prefix alone: a mature asset is read/deleted from the PRIVATE binding even if
// its key lacks the restricted/ prefix (the bytes were signed into the private bucket by
// the app). Fail closed: if the rating lookup fails, restricted/ keys still resolve to
// the private binding, and an ordinary key with an unknown rating resolves to null —
// the caller skips + logs rather than touching the public bucket on a guess.
async function ratingForSeries(env: Env, seriesId: string): Promise<string | null> {
  try {
    const rows = await db<{ content_rating: string }[]>(env, `series?id=eq.${seriesId}&select=content_rating`);
    return rows[0]?.content_rating ?? null;
  } catch { return null; }
}

async function ratingForChapterAsset(env: Env, key: string): Promise<string | null> {
  try {
    const rows = await db<{ chapters: { series: { content_rating: string } | null } | null }[]>(
      env, `chapter_assets?storage_key=eq.${encodeURIComponent(key)}&select=chapters(series(content_rating))`);
    return rows[0]?.chapters?.series?.content_rating ?? null;
  } catch { return null; }
}

async function resolveBucket(env: Env, key: string, seriesId?: string): Promise<R2Bucket | null> {
  const rating = seriesId ? await ratingForSeries(env, seriesId) : await ratingForChapterAsset(env, key);
  if (rating === "mature") return privateBucketFor(env);
  if (key.startsWith("restricted/")) return privateBucketFor(env); // object physically lives in the private bucket
  if (rating !== null) return env.MEDIA;
  return null; // ambiguous: unknown rating + ordinary key — skip + log (fail closed)
}

async function readHead(env: Env, key: string, bucket: R2Bucket): Promise<{ info: ReturnType<typeof inspect>; size: number } | null> {
  let len = HEAD;
  while (true) {
    const obj = await bucket.get(key, { range: { offset: 0, length: len } });
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    const info = inspect(bytes);
    if (info.status === "need_more" && len < HEAD_MAX && obj.size > len) { len = Math.min(HEAD_MAX, Math.max(len * 2, info.needed)); continue; }
    return { info: info.status === "need_more" ? { status: "invalid" } : info, size: obj.size };
  }
}

function acceptable(info: ReturnType<typeof inspect>, size: number, maxBytes: number, minSide: number, maxW: number, maxH: number) {
  if (info.status !== "ok") return null;
  const { w, h } = info;
  if (size > maxBytes || w < minSide || h < minSide || w > maxW || h > maxH || w * h > MAX_PIXELS) return null;
  return info;
}

async function processChapterAsset(env: Env, key: string) {
  const rows = await db<{ id: string; chapter_id: string; mime_type: string; processing_status: string }[]>(
    env, `chapter_assets?storage_key=eq.${encodeURIComponent(key)}&select=id,chapter_id,mime_type,processing_status`);
  const row = rows[0];
  if (!row) { console.warn(JSON.stringify({ evt: "unknown_object", key })); return; } // replaced or deleted before the event arrived
  if (row.processing_status === "ready" || row.processing_status === "failed") return; // duplicate delivery: already decided

  const bucket = await resolveBucket(env, key);
  // Fail closed AND loud: never guess a bucket, and never ack-and-forget (that would leave the chapter stuck in
  // "uploading"). Retrying backs off and finally lands the message in the dead-letter queue.
  if (!bucket) throw new Retryable(`content rating unresolved for ${key}`);
  const head = await readHead(env, key, bucket);
  if (!head) return; // object already gone
  const good = acceptable(head.info, head.size, CHAPTER_MAX, 100, 8000, 30000);
  const ok = !!good && good.mime === row.mime_type; // the bytes must match what the upload was authorised as
  const patch = ok ? { processing_status: "ready", original_width: good!.w, original_height: good!.h, file_size: head.size, mime_type: good!.mime }
                   : { processing_status: "failed" };
  const updated = await db<unknown[]>(env, `chapter_assets?storage_key=eq.${encodeURIComponent(key)}&processing_status=in.(pending,processing)`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch) });
  if (!ok && updated.length) await bucket.delete(key); // rejected files are removed once the failure is recorded

  const all = await db<{ processing_status: string }[]>(env, `chapter_assets?chapter_id=eq.${row.chapter_id}&select=processing_status`);
  const gate = `chapters?id=eq.${row.chapter_id}&publication_status=in.(uploading,processing,failed)`;
  if (all.some((r) => r.processing_status === "failed")) await db(env, gate, { method: "PATCH", body: JSON.stringify({ publication_status: "failed" }) });
  else if (all.length && all.every((r) => r.processing_status === "ready")) await db(env, gate, { method: "PATCH", body: JSON.stringify({ publication_status: "draft" }) });
}

// Covers get the same byte-level checks. Only after they pass is the series row pointed at the new key,
// and the previous cover object is deleted.
async function processCover(env: Env, key: string, seriesId: string) {
  const bucket = await resolveBucket(env, key, seriesId);
  if (!bucket) throw new Retryable(`content rating unresolved for cover ${key}`); // fail closed, retried then DLQ
  const head = await readHead(env, key, bucket);
  if (!head) return;
  const good = acceptable(head.info, head.size, COVER_MAX, 200, 6000, 9000);
  if (!good) { await bucket.delete(key); console.warn(JSON.stringify({ evt: "cover_rejected", key })); return; }
  const cur = await db<{ cover_url: string | null }[]>(env, `series?id=eq.${seriesId}&select=cover_url`);
  if (!cur.length) { await bucket.delete(key); return; } // series deleted
  if (cur[0].cover_url === key) return;
  await db(env, `series?id=eq.${seriesId}`, { method: "PATCH", body: JSON.stringify({ cover_url: key }) });
  if (cur[0].cover_url) {
    // The previous cover belongs to the same series: resolve its bucket by that rating too.
    const oldBucket = (await resolveBucket(env, cur[0].cover_url, seriesId)) ?? bucketFor(env, cur[0].cover_url);
    await oldBucket.delete(cur[0].cover_url);
  }
}

async function processKey(env: Env, key: string) {
  const kind = classifyKey(key);
  if (kind === "cover") return processCover(env, key, COVER_KEY.exec(key)![1]);
  if (kind === "chapter") return processChapterAsset(env, key);
  console.warn(JSON.stringify({ evt: "unexpected_key", key })); // not an app-issued key; leave it for the orphan scanner
}

type Job = { id: number; object_key: string };

// Drains cleanup_jobs: deletes R2 objects whose database rows are gone. Deleting a missing object counts as success,
// a key that is referenced again is skipped, and failures are retried with exponential backoff (see cleanup_finish).
async function runCleanup(env: Env) {
  const jobs = await db<Job[]>(env, "rpc/cleanup_due", { method: "POST", body: JSON.stringify({ p_limit: 200 }) });
  for (const j of jobs) {
    try {
      const ref = await db<boolean>(env, "rpc/cleanup_is_referenced", { method: "POST", body: JSON.stringify({ k: j.object_key }) });
      if (!ref) {
        // The owning row is gone by design here, so resolve by the series id embedded in
        // the key (<seriesId>/... or restricted/<seriesId>/...); if the series is gone too,
        // fall back to the prefix rule — deleting from the wrong bucket is a no-op orphan,
        // never a privacy leak (cleanup only deletes, it never publishes).
        const seg = j.object_key.replace(/^restricted\//, "").split("/")[0];
        const bucket = (await resolveBucket(env, j.object_key, seg)) ?? bucketFor(env, j.object_key);
        await bucket.delete(j.object_key);
      }
      await db(env, "rpc/cleanup_finish", { method: "POST", body: JSON.stringify({ p_id: j.id }) });
    } catch (e) {
      console.error(JSON.stringify({ evt: "cleanup_failed", key: j.object_key, error: String(e) }));
      await db(env, "rpc/cleanup_finish", { method: "POST", body: JSON.stringify({ p_id: j.id, p_error: String(e).slice(0, 300) }) }).catch(() => {});
    }
  }
  await db(env, "rpc/cleanup_prune", { method: "POST", body: "{}" });
}

// Dry-run orphan scan (MED-002): lists R2 keys a page at a time, records unreferenced ones as candidates. Never deletes.
// A key must also be older than a day so an object whose database row is still being written is not flagged.
async function runOrphanScan(env: Env) {
  const cutoff = Date.now() - 24 * 3600 * 1000;
  let seen = 0;
  // BOTH buckets are scanned; the private bucket is mandatory (privateBucketFor throws if it is missing).
  for (const [name, bucket] of [["public", env.MEDIA], ["private", privateBucketFor(env)]] as const) {
    let cursor: string | undefined, pages = 0;
    do {
      const list = await bucket.list({ cursor, limit: 500 });
      const old = list.objects.filter((o) => o.uploaded.getTime() < cutoff);
      if (old.length) {
        const orphans = await db<string[]>(env, "rpc/orphan_filter", { method: "POST", body: JSON.stringify({ p_keys: old.map((o) => o.key) }) });
        const set = new Set(orphans);
        for (const o of old) if (set.has(o.key)) await db(env, "rpc/orphan_record", { method: "POST", body: JSON.stringify({ p_key: o.key, p_size: o.size, p_uploaded: o.uploaded.toISOString() }) });
        const referenced = old.filter((o) => !set.has(o.key)).map((o) => o.key);
        if (referenced.length) await db(env, "rpc/orphan_resolve", { method: "POST", body: JSON.stringify({ p_keys: referenced }) });
      }
      seen += list.objects.length;
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor && ++pages < 40); // bounded per run; very large buckets need a stored cursor
    console.log(JSON.stringify({ evt: "orphan_scan_bucket_done", bucket: name, pages }));
  }
  console.log(JSON.stringify({ evt: "orphan_scan_done", seen }));
}

// ── Account deletion purge (grace period elapsed) ──
// The DB lists due accounts (accounts_due_for_deletion, service role only). For each: delete the objects keyed by the user/ticket ids
// (avatars/, banners/, support attachments in the PRIVATE bucket), then delete the auth user through the Auth admin API, which cascades
// the profile and everything it owns. Series/chapter media rows are removed by the same cascade and the existing cleanup queue deletes
// their R2 objects. A failure for one account is logged and retried on the next run; nothing is half-reported as done.
export async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<number> {
  let cursor: string | undefined, n = 0;
  do {
    const l = await bucket.list({ prefix, cursor, limit: 500 });
    if (l.objects.length) { await bucket.delete(l.objects.map((o) => o.key)); n += l.objects.length; }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  return n;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** True only while the deletion request still exists and its date has passed (service role reads the table directly; ids are validated before this is called). */
async function stillDue(env: Env, userId: string): Promise<boolean> {
  const rows = await db<{ user_id: string }[]>(env, `account_deletion_requests?select=user_id&user_id=eq.${userId}&scheduled_for=lte.${encodeURIComponent(new Date().toISOString())}`);
  return Array.isArray(rows) && rows.length === 1;
}
export async function runAccountPurge(env: Env, limit = 20): Promise<number> {
  const due = await db<{ user_id: string; ticket_ids: string[] }[]>(env, "rpc/accounts_due_for_deletion", { method: "POST", body: JSON.stringify({ p_limit: limit }) });
  let done = 0;
  for (const a of due) {
    try {
      if (!UUID.test(a.user_id) || !(a.ticket_ids ?? []).every((t) => UUID.test(t))) throw new Error("unexpected id format");   // never build a prefix from unvalidated input
      // The user may have cancelled (or the row been removed) after the list was read: confirm before anything irreversible, and again before the Auth delete.
      if (!(await stillDue(env, a.user_id))) { console.log(JSON.stringify({ evt: "account_purge_skipped", user: a.user_id, reason: "no longer due" })); continue; }
      await deletePrefix(env.MEDIA, `avatars/${a.user_id}/`);
      await deletePrefix(env.MEDIA, `banners/${a.user_id}/`);
      for (const t of a.ticket_ids ?? []) await deletePrefix(privateBucketFor(env), `restricted/support/${t}/`);
      if (!(await stillDue(env, a.user_id))) { console.log(JSON.stringify({ evt: "account_purge_skipped", user: a.user_id, reason: "cancelled during purge" })); continue; }
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${a.user_id}`, { method: "DELETE", headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` } });
      if (!res.ok && res.status !== 404) throw new Error(`auth delete failed: ${res.status}`);
      done++;
      console.log(JSON.stringify({ evt: "account_purged", user: a.user_id }));
    } catch (e) { console.error(JSON.stringify({ evt: "account_purge_failed", user: a.user_id, error: String(e).slice(0, 300) })); }
  }
  return done;
}

export default {
  // Cron trigger (see wrangler.toml): publishes scheduled chapters that are due and prunes old notifications.
  async scheduled(event: ScheduledController, env: Env) {
    assertEnv(env);
    if (event.cron === "0 3 * * *") { await runOrphanScan(env); return; }
    const results = await Promise.allSettled([
      db(env, "rpc/run_scheduled_jobs", { method: "POST", body: "{}" }),
      runCleanup(env),
      runAccountPurge(env),
    ]);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    if (failed) throw failed.reason; // surfaces in Worker logs and cron failure metrics
  },
  async queue(batch: MessageBatch<Msg>, env: Env) {
    assertEnv(env); // throws => the whole batch is retried; nothing is processed with a missing binding
    for (const m of batch.messages) {
      try {
        if (m.body.action === "PutObject" || m.body.action === "CompleteMultipartUpload") await processKey(env, m.body.object.key);
        m.ack();
      } catch (e) {
        // Classified failure handling: a Retryable (Supabase 5xx/429/408, network) backs
        // off and retries, eventually reaching the dead-letter queue after max_retries.
        // A permanent failure (bad message, missing binding, unknown key) is acknowledged
        // so it cannot poison the queue or loop forever.
        console.error(JSON.stringify({ evt: "process_failed", key: m.body.object?.key, attempts: m.attempts, retryable: e instanceof Retryable, error: String(e) }));
        if (e instanceof Retryable) m.retry({ delaySeconds: retryDelaySeconds(m.attempts) });
        else m.ack();
      }
    }
  },
};
