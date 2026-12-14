import test from "node:test";
import assert from "node:assert/strict";
import { resolveBuckets, StorageConfigError } from "../src/lib/storage-config";

const valid = {
  B2_PUBLIC_BUCKET: "m2m-media",
  B2_PRIVATE_BUCKET: "m2m-media-private",
  B2_REGION: "eu-central-003",
  B2_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com",
  B2_PUBLIC_BASE_URL: "https://media.example.com",
  NEXT_PUBLIC_CDN_URL: "https://media.example.com",
  B2_APPLICATION_KEY_ID: "test-key-id",
  B2_APPLICATION_KEY: "test-secret",
};

test("both buckets are mandatory (no private-to-public fallback)", () => {
  assert.throws(() => resolveBuckets({ ...valid, B2_PUBLIC_BUCKET: "" }), StorageConfigError);
  assert.throws(() => resolveBuckets({ ...valid, B2_PRIVATE_BUCKET: " " }), StorageConfigError);
  assert.throws(() => resolveBuckets({}), StorageConfigError);
});

test("private bucket must differ from the public bucket", () => {
  assert.throws(() => resolveBuckets({ ...valid, B2_PRIVATE_BUCKET: valid.B2_PUBLIC_BUCKET }), /must be different/);
});

test("valid B2 configuration resolves normalized values", () => {
  assert.deepEqual(resolveBuckets({ ...valid, B2_ENDPOINT: valid.B2_ENDPOINT + "/", B2_PUBLIC_BASE_URL: valid.B2_PUBLIC_BASE_URL + "/", NEXT_PUBLIC_CDN_URL: valid.NEXT_PUBLIC_CDN_URL + "/" }), {
    publicBucket: "m2m-media",
    privateBucket: "m2m-media-private",
    endpoint: valid.B2_ENDPOINT,
    region: "eu-central-003",
    publicBaseUrl: valid.B2_PUBLIC_BASE_URL,
  });
});

test("endpoint must match the configured B2 region", () => {
  assert.throws(() => resolveBuckets({ ...valid, B2_ENDPOINT: "https://s3.us-west-004.backblazeb2.com" }), /match the configured B2 region/);
});

test("public delivery URL must use HTTPS", () => {
  assert.throws(() => resolveBuckets({ ...valid, B2_PUBLIC_BASE_URL: "http://media.example.com" }), /HTTPS public delivery URL/);
});

test("public base URL and browser CDN URL must match exactly", () => {
  assert.throws(() => resolveBuckets({ ...valid, NEXT_PUBLIC_CDN_URL: "https://other.example.com" }), /same public delivery hostname/);
  assert.throws(() => resolveBuckets({ ...valid, NEXT_PUBLIC_CDN_URL: "https://media.example.com/assets" }), /without a path/);
});

test("B2 credentials are mandatory", () => {
  assert.throws(() => resolveBuckets({ ...valid, B2_APPLICATION_KEY: "" }), /credentials are not configured/);
});
