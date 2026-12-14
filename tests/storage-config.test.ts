import test from "node:test";
import assert from "node:assert/strict";
import { resolveBuckets, StorageConfigError } from "../src/lib/storage-config";

test("both buckets are mandatory (no private->public fallback, no default public name)", () => {
  assert.throws(() => resolveBuckets({ R2_BUCKET: "pub" }), StorageConfigError);
  assert.throws(() => resolveBuckets({ R2_PRIVATE_BUCKET: "priv" }), StorageConfigError);
  assert.throws(() => resolveBuckets({ R2_BUCKET: "pub", R2_PRIVATE_BUCKET: "  " }), StorageConfigError);
  assert.throws(() => resolveBuckets({}), StorageConfigError);
});
test("private bucket must differ from the public bucket", () => {
  assert.throws(() => resolveBuckets({ R2_BUCKET: "same", R2_PRIVATE_BUCKET: "same" }), /different bucket/);
});
test("valid configuration resolves", () => {
  assert.deepEqual(resolveBuckets({ R2_BUCKET: "m2m-media", R2_PRIVATE_BUCKET: "m2m-media-private" }), { publicBucket: "m2m-media", privateBucket: "m2m-media-private" });
});
