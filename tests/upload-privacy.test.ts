import test from "node:test";
import assert from "node:assert/strict";
import { decideUploadPrivacy, assertKeysMatchPrivacy } from "../src/lib/upload-privacy";

const S = "11111111-1111-1111-1111-111111111111";
const on = async () => true, off = async () => false;
const boom = async (): Promise<boolean> => { throw new Error("must not be evaluated"); };

test("DB lookup failure fails closed (never public)", async () => {
  const d = await decideUploadPrivacy({ lookupFailed: true, found: false, rating: undefined }, on);
  assert.equal(d.ok, false);
});
test("missing row, null rating and unknown rating fail closed", async () => {
  assert.equal((await decideUploadPrivacy({ lookupFailed: false, found: false, rating: undefined }, on)).ok, false);
  assert.equal((await decideUploadPrivacy({ lookupFailed: false, found: true, rating: null }, on)).ok, false);
  assert.equal((await decideUploadPrivacy({ lookupFailed: false, found: true, rating: "explicit" }, on)).ok, false);
});
test("mature is blocked while the switch is off and private when on", async () => {
  const blocked = await decideUploadPrivacy({ lookupFailed: false, found: true, rating: "mature" }, off);
  assert.deepEqual(blocked, { ok: false, status: 403, error: "Mature content is disabled platform-wide." });
  assert.deepEqual(await decideUploadPrivacy({ lookupFailed: false, found: true, rating: "mature" }, on), { ok: true, privacy: "private" });
});
test("everyone/teen are public and never consult the mature switch", async () => {
  for (const r of ["everyone", "teen"]) assert.deepEqual(await decideUploadPrivacy({ lookupFailed: false, found: true, rating: r }, boom), { ok: true, privacy: "public" });
});
test("a failing switch lookup propagates instead of being read as enabled", async () => {
  await assert.rejects(decideUploadPrivacy({ lookupFailed: false, found: true, rating: "mature" }, boom));
});
test("key/privacy mismatch is rejected in both directions", () => {
  assert.equal(assertKeysMatchPrivacy([`${S}/a.jpg`], "private"), false);
  assert.equal(assertKeysMatchPrivacy([`restricted/${S}/a.jpg`], "public"), false);
  assert.equal(assertKeysMatchPrivacy([`restricted/${S}/a.jpg`, `${S}/b.jpg`], "private"), false);
  assert.equal(assertKeysMatchPrivacy([], "public"), false);
  assert.equal(assertKeysMatchPrivacy([null], "public"), false);
  assert.equal(assertKeysMatchPrivacy([`restricted/${S}/a.jpg`], "private"), true);
  assert.equal(assertKeysMatchPrivacy([`${S}/a.jpg`], "public"), true);
});
