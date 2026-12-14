import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "../src/image";
import { CHAPTER_KEY, COVER_KEY, classifyKey, bucketKindForKey, seriesIdFromKey, isRetryableStatus, retryDelaySeconds } from "../src/policy";
import worker from "../src/index";

const SERIES = "10000000-0000-0000-0000-000000000001";
const CHAPTER = "20000000-0000-0000-0000-000000000001";
const ASSET = "30000000-0000-0000-0000-000000000001";
const chapterKey = (restricted = false) => `${restricted ? "restricted/" : ""}${SERIES}/${CHAPTER}/${ASSET}.png`;
const coverKey = (restricted = false) => `${restricted ? "restricted/" : ""}${SERIES}/cover/${ASSET}.png`;

// Minimal valid PNG header (+IHDR) describing 1200x1800.
function png(): Uint8Array {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, 1200);
  dv.setUint32(20, 1800);
  return b;
}

function bucket(label: string, bytes: Uint8Array, log: string[]) {
  return {
    get: async (key: string) => { log.push(`${label}:get:${key}`); return { size: bytes.length, arrayBuffer: async () => bytes.buffer }; },
    delete: async (key: string) => { log.push(`${label}:delete:${key}`); },
    list: async () => ({ objects: [], truncated: false }),
    put: async () => undefined,
  };
}

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "Content-Type": "application/json" } });
type Call = { url: string; method: string; body?: string };

function installFetch(handler: (url: string, method: string, body?: string) => unknown | undefined) {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({ url, method, body });
    return json(handler(url, method, body) ?? null);
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

function message(key: string) {
  const state = { acked: 0, retried: 0 };
  return {
    state,
    m: { body: { action: "PutObject", object: { key, size: 40 } }, attempts: 0, ack: () => { state.acked++; }, retry: () => { state.retried++; } },
  };
}

test("key classification and bucket kind", () => {
  assert.equal(classifyKey(chapterKey()), "chapter");
  assert.equal(classifyKey(chapterKey(true)), "chapter");
  assert.equal(classifyKey(coverKey()), "cover");
  assert.equal(classifyKey("not/a/key.png"), "unexpected");
  assert.equal(seriesIdFromKey(chapterKey()), SERIES);
  assert.equal(seriesIdFromKey(coverKey(true)), SERIES);
  assert.equal(bucketKindForKey(chapterKey()), "public");
  assert.equal(bucketKindForKey(chapterKey(true)), "private");
  assert.ok(CHAPTER_KEY.test(chapterKey()));
  assert.ok(COVER_KEY.test(coverKey()));
});

test("retry classification: 5xx/429/408 retry, 4xx permanent", () => {
  for (const s of [500, 503, 429, 408]) assert.equal(isRetryableStatus(s), true, String(s));
  for (const s of [400, 404]) assert.equal(isRetryableStatus(s), false, String(s));
  assert.equal(retryDelaySeconds(0), 5);
  assert.equal(retryDelaySeconds(1), 10);
  assert.equal(retryDelaySeconds(99), 300);
});

test("public chapter asset: validated, marked ready", async () => {
  const bytes = png();
  assert.equal(inspect(bytes).status, "ok");
  const log: string[] = [];
  const { calls, restore } = installFetch((url) => {
    if (url.includes("chapter_assets?storage_key=eq.") && url.includes("select=chapters")) return [{ chapters: { series: { content_rating: "everyone" } } }];
    if (url.includes("chapter_assets?storage_key=eq.")) return [{ id: ASSET, chapter_id: CHAPTER, mime_type: "image/png", processing_status: "pending" }];
    if (url.includes("chapter_assets?chapter_id=eq.")) return [{ processing_status: "ready" }];
    return [];
  });
  try {
    const env = { MEDIA: bucket("public", bytes, log), MEDIA_PRIVATE: bucket("private", bytes, log), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    const { m, state } = message(chapterKey());
    await worker.queue({ messages: [m] } as never, env);
    assert.equal(state.acked, 1);
    assert.ok(log.some((l) => l.startsWith("public:get:")));
    assert.ok(!log.some((l) => l.startsWith("private:get:")));
    const patch = calls.find((c) => c.method === "PATCH" && c.url.includes("chapter_assets"));
    assert.ok(patch, "asset status PATCH expected");
    assert.match(String(patch!.body), /"processing_status":"ready"/);
  } finally { restore(); }
});

test("mature chapter asset is read from the PRIVATE bucket only", async () => {
  const bytes = png();
  const log: string[] = [];
  const { restore } = installFetch((url) => {
    if (url.includes("chapter_assets?storage_key=eq.") && url.includes("select=chapters")) return [{ chapters: { series: { content_rating: "mature" } } }];
    if (url.includes("chapter_assets?storage_key=eq.")) return [{ id: ASSET, chapter_id: CHAPTER, mime_type: "image/png", processing_status: "pending" }];
    if (url.includes("chapter_assets?chapter_id=eq.")) return [{ processing_status: "ready" }];
    return [];
  });
  try {
    const env = { MEDIA: bucket("public", bytes, log), MEDIA_PRIVATE: bucket("private", bytes, log), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    const { m, state } = message(chapterKey(true));
    await worker.queue({ messages: [m] } as never, env);
    assert.equal(state.acked, 1);
    assert.ok(log.some((l) => l.startsWith("private:get:")), "private bucket must be used");
    assert.ok(!log.some((l) => l.startsWith("public:get:")), "public bucket must never serve mature media");
  } finally { restore(); }
});

test("a missing MEDIA_PRIVATE binding fails the whole batch (retried), never a public-bucket fallback", async () => {
  const bytes = png();
  const log: string[] = [];
  const { restore } = installFetch(() => []);
  try {
    const env = { MEDIA: bucket("public", bytes, log), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    const { m, state } = message(chapterKey(true));
    await assert.rejects(worker.queue({ messages: [m] } as never, env), /MEDIA_PRIVATE/);
    assert.equal(state.acked, 0, "a misconfigured Worker must not acknowledge (lose) uploads");
    assert.equal(log.length, 0, "no bucket is touched");
  } finally { restore(); }
});

test("a placeholder SUPABASE_URL is rejected at startup", async () => {
  const bytes = png(); const log: string[] = [];
  const env = { MEDIA: bucket("public", bytes, log), MEDIA_PRIVATE: bucket("private", bytes, log), SUPABASE_URL: "https://YOUR-PROJECT.supabase.co", SUPABASE_SERVICE_KEY: "key" } as never;
  await assert.rejects(worker.queue({ messages: [] } as never, env), /placeholder/);
});

test("unresolvable rating on an ordinary key is retried (-> DLQ), not acked and forgotten", async () => {
  const bytes = png(); const log: string[] = [];
  const { restore } = installFetch((url) => {
    if (url.includes("select=chapters")) return [];            // rating lookup returns nothing
    if (url.includes("chapter_assets?storage_key=eq.")) return [{ id: ASSET, chapter_id: CHAPTER, mime_type: "image/png", processing_status: "pending" }];
    return [];
  });
  try {
    const env = { MEDIA: bucket("public", bytes, log), MEDIA_PRIVATE: bucket("private", bytes, log), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    const { m, state } = message(chapterKey());
    await worker.queue({ messages: [m] } as never, env);
    assert.equal(state.retried, 1);
    assert.equal(state.acked, 0);
    assert.equal(log.length, 0, "no bucket guessed");
  } finally { restore(); }
});

test("orphan scan lists BOTH buckets", async () => {
  const listed: string[] = [];
  const mk = (n: string) => ({ list: async () => { listed.push(n); return { objects: [], truncated: false }; } });
  const { restore } = installFetch(() => []);
  try {
    const env = { MEDIA: mk("public"), MEDIA_PRIVATE: mk("private"), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    await worker.scheduled({ cron: "0 3 * * *" } as never, env);
    assert.deepEqual(listed.sort(), ["private", "public"]);
  } finally { restore(); }
});

test("Supabase 5xx is retryable (not acknowledged), so the message backs off", async () => {
  const bytes = png();
  const log: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response("upstream down", { status: 503 })) as typeof fetch;
  try {
    const env = { MEDIA: bucket("public", bytes, log), MEDIA_PRIVATE: bucket("private", bytes, log), SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_KEY: "key" } as never;
    const { m, state } = message(chapterKey());
    await worker.queue({ messages: [m] } as never, env);
    assert.equal(state.retried, 1);
    assert.equal(state.acked, 0);
  } finally { globalThis.fetch = original; }
});
