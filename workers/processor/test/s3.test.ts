import { test } from "node:test";
import assert from "node:assert/strict";
import { B2S3 } from "../src/s3";

test("B2 client signs requests and performs ranged reads", async () => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const client = new B2S3({ endpoint: "https://s3.eu-central-003.backblazeb2.com", region: "eu-central-003", keyId: "key-id", applicationKey: "secret" },
    (async (input, init) => {
      seen.push({ url: String(input), init });
      return new Response(new Uint8Array([1, 2, 3]), { status: 206, headers: { "content-length": "3" } });
    }) as typeof fetch);
  const bytes = await client.getRange("private-bucket", "restricted/a b/page.png", 0, 2);
  assert.deepEqual([...bytes!], [1, 2, 3]);
  assert.match(seen[0].url, /private-bucket\/restricted\/a%20b\/page.png/);
  const headers = new Headers(seen[0].init?.headers);
  assert.match(headers.get("authorization") ?? "", /^AWS4-HMAC-SHA256 Credential=key-id\//);
  assert.ok(headers.get("x-amz-date"));
  assert.equal(headers.get("range"), "bytes=0-2");
});

test("B2 client lists object versions and delete markers for permanent erasure", async () => {
  const xml = `<ListVersionsResult><IsTruncated>false</IsTruncated><Version><Key>restricted/a.png</Key><VersionId>v1</VersionId><IsLatest>true</IsLatest><LastModified>2026-01-01T00:00:00.000Z</LastModified><Size>12</Size></Version><DeleteMarker><Key>restricted/b.png</Key><VersionId>v2</VersionId><IsLatest>true</IsLatest><LastModified>2026-01-02T00:00:00.000Z</LastModified></DeleteMarker></ListVersionsResult>`;
  const seen: string[] = [];
  const client = new B2S3({ endpoint: "https://s3.eu-central-003.backblazeb2.com", region: "eu-central-003", keyId: "id", applicationKey: "secret" },
    (async (input) => { seen.push(String(input)); return new Response(xml); }) as typeof fetch);
  const page = await client.listObjectVersions("private-bucket", "restricted/");
  assert.equal(page.versions.length, 2);
  assert.equal(page.versions[0].versionId, "v1");
  assert.equal(page.versions[1].deleteMarker, true);
  assert.match(seen[0], /versions=/);
});

test("B2 client rejects insecure endpoints", () => {
  assert.throws(() => new B2S3({ endpoint: "http://localhost:9000", region: "x", keyId: "id", applicationKey: "secret" }), /HTTPS/);
});
