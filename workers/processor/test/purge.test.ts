import test from "node:test";
import assert from "node:assert/strict";
import { deletePrefix, runAccountPurge, type Env } from "../src/index";

const U = "00000000-0000-0000-0000-0000000000aa", T = "11111111-1111-1111-1111-111111111111";
function bucket(keys: string[]) {
  const deleted: string[] = [];
  return { deleted, list: async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
    const m = keys.filter((k) => k.startsWith(prefix)); const start = cursor ? Number(cursor) : 0; const page = m.slice(start, start + 2);
    return { objects: page.map((key) => ({ key })), truncated: start + 2 < m.length, cursor: String(start + 2) };
  }, delete: async (k: string | string[]) => { deleted.push(...(Array.isArray(k) ? k : [k])); } };
}
const mk = (pub: ReturnType<typeof bucket>, priv: ReturnType<typeof bucket>): Env => ({ MEDIA: pub as never, MEDIA_PRIVATE: priv as never, SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "svc" });

test("deletePrefix pages through and deletes only the prefix", async () => {
  const b = bucket([`avatars/${U}/1.png`, `avatars/${U}/2.png`, `avatars/${U}/3.png`, `avatars/other/1.png`]);
  assert.equal(await deletePrefix(b as never, `avatars/${U}/`), 3); assert.ok(!b.deleted.some((k) => k.includes("other")));
});

test("account purge: deletes owned objects then the auth user; a failing account does not stop the others", async () => {
  const pub = bucket([`avatars/${U}/a.png`, `banners/${U}/b.png`, "avatars/someone/else.png"]), priv = bucket([`restricted/support/${T}/f.png`, "restricted/support/other/x.png"]);
  const calls: string[] = []; const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (String(url).includes("rpc/accounts_due_for_deletion")) return new Response(JSON.stringify([{ user_id: U, ticket_ids: [T] }, { user_id: "not-a-uuid", ticket_ids: [] }]), { status: 200 });
    if (String(url).includes("account_deletion_requests")) return new Response(JSON.stringify([{ user_id: U }]), { status: 200 });
    if (String(url).includes(`/auth/v1/admin/users/${U}`)) return new Response("{}", { status: 200 });
    return new Response("{}", { status: 500 });
  }) as typeof fetch;
  try { assert.equal(await runAccountPurge(mk(pub, priv)), 1); } finally { globalThis.fetch = orig; }
  assert.deepEqual(pub.deleted.sort(), [`avatars/${U}/a.png`, `banners/${U}/b.png`]); assert.deepEqual(priv.deleted, [`restricted/support/${T}/f.png`]);
  assert.ok(calls.some((c) => c.startsWith("DELETE") && c.includes(U))); assert.ok(!calls.some((c) => c.includes("not-a-uuid")));       // malformed ids are never used
});

test("account purge: an Auth API failure is not counted as done", async () => {
  const pub = bucket([]), priv = bucket([]); const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string) => String(url).includes("rpc/") ? new Response(JSON.stringify([{ user_id: U, ticket_ids: [] }]), { status: 200 }) : String(url).includes("account_deletion_requests") ? new Response(JSON.stringify([{ user_id: U }]), { status: 200 }) : new Response("no", { status: 500 })) as typeof fetch;
  try { assert.equal(await runAccountPurge(mk(pub, priv)), 0); } finally { globalThis.fetch = orig; }
});

test("account purge: a deletion cancelled after the list was read deletes nothing", async () => {
  const pub = bucket([`avatars/${U}/a.png`]), priv = bucket([`restricted/support/${T}/f.png`]); const calls: string[] = []; const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (String(url).includes("rpc/accounts_due_for_deletion")) return new Response(JSON.stringify([{ user_id: U, ticket_ids: [T] }]), { status: 200 });
    if (String(url).includes("account_deletion_requests")) return new Response("[]", { status: 200 });   // the request row is gone: cancelled
    return new Response("{}", { status: 500 });
  }) as typeof fetch;
  try { assert.equal(await runAccountPurge(mk(pub, priv)), 0); } finally { globalThis.fetch = orig; }
  assert.deepEqual(pub.deleted, []); assert.deepEqual(priv.deleted, []); assert.ok(!calls.some((c) => c.startsWith("DELETE")));
});

test("account purge: cancelled while objects were being removed still stops before the Auth delete", async () => {
  const pub = bucket([`avatars/${U}/a.png`]), priv = bucket([]); const calls: string[] = []; const orig = globalThis.fetch; let checks = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (String(url).includes("rpc/accounts_due_for_deletion")) return new Response(JSON.stringify([{ user_id: U, ticket_ids: [] }]), { status: 200 });
    if (String(url).includes("account_deletion_requests")) return new Response(++checks === 1 ? JSON.stringify([{ user_id: U }]) : "[]", { status: 200 });
    return new Response("{}", { status: 500 });
  }) as typeof fetch;
  try { assert.equal(await runAccountPurge(mk(pub, priv)), 0); } finally { globalThis.fetch = orig; }
  assert.ok(!calls.some((c) => c.startsWith("DELETE")));          // the auth user is never deleted
});
