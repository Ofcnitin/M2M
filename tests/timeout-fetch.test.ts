import { test } from "node:test";
import assert from "node:assert/strict";
import { timeoutFetch, envTimeout } from "../src/lib/supabase/timeout-fetch";

// Like real fetch: rejects at once for an already-aborted signal, otherwise stays pending until aborted.
const hang: typeof fetch = (_i, init) => new Promise((_res, rej) => {
  const sig = init?.signal; if (!sig) return;
  if (sig.aborted) return rej(sig.reason);
  sig.addEventListener("abort", () => rej(sig.reason), { once: true });
});

test("a hung backend is aborted at the deadline instead of waiting for the platform timeout", async () => {
  const t0 = Date.now();
  await assert.rejects(timeoutFetch(80, hang)("https://example.supabase.co/auth/v1/user"), /timed out after 80 ms/);
  assert.ok(Date.now() - t0 < 1000);
});

test("a fast response passes through untouched", async () => {
  const ok: typeof fetch = async () => new Response("[]", { status: 200 });
  const res = await timeoutFetch(1000, ok)("https://example.supabase.co/rest/v1/series");
  assert.equal(res.status, 200); assert.equal(await res.text(), "[]");
});

test("the caller's own abort signal still cancels the request", async () => {
  const ctrl = new AbortController();
  const p = timeoutFetch(5000, hang)("https://example.supabase.co/x", { signal: ctrl.signal });
  ctrl.abort(new Error("caller cancelled"));
  await assert.rejects(p, /caller cancelled/);
  await assert.rejects(timeoutFetch(5000, hang)("https://example.supabase.co/x", { signal: AbortSignal.abort(new Error("already")) }), /already/);
});

test("SUPABASE_FETCH_TIMEOUT_MS is honoured only inside a sane range", () => {
  const prev = process.env.SUPABASE_FETCH_TIMEOUT_MS;
  try {
    process.env.SUPABASE_FETCH_TIMEOUT_MS = "2000"; assert.equal(envTimeout(8000), 2000);
    process.env.SUPABASE_FETCH_TIMEOUT_MS = "5"; assert.equal(envTimeout(8000), 8000);
    process.env.SUPABASE_FETCH_TIMEOUT_MS = "abc"; assert.equal(envTimeout(8000), 8000);
    delete process.env.SUPABASE_FETCH_TIMEOUT_MS; assert.equal(envTimeout(8000), 8000);
  } finally { if (prev === undefined) delete process.env.SUPABASE_FETCH_TIMEOUT_MS; else process.env.SUPABASE_FETCH_TIMEOUT_MS = prev; }
});
