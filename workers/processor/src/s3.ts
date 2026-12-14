/**
 * Minimal Backblaze B2 S3-compatible client for Cloudflare Workers.
 * Uses AWS Signature Version 4 and WebCrypto; no Node APIs or SDK dependency.
 */
export interface B2Config {
  endpoint: string;
  region: string;
  keyId: string;
  applicationKey: string;
}
export interface ListedObject { key: string; size: number; lastModified: string; etag?: string }
export interface ListedVersion { key: string; versionId: string; isLatest: boolean; lastModified: string; size: number; deleteMarker: boolean }
export interface ObjectPage { objects: ListedObject[]; nextToken?: string; truncated: boolean }
export interface VersionPage { versions: ListedVersion[]; keyMarker?: string; versionIdMarker?: string; truncated: boolean }

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (value: string | Uint8Array) =>
  hex(await crypto.subtle.digest("SHA-256", typeof value === "string" ? encoder.encode(value) : value));
const hmac = async (key: ArrayBuffer | Uint8Array, value: string) => {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, encoder.encode(value)));
};
const awsEncode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const canonicalQuery = (params: Record<string, string>) =>
  Object.entries(params).map(([k, v]) => [awsEncode(k), awsEncode(v)] as const)
    .sort(([ak, av], [bk, bv]) => ak.localeCompare(bk) || av.localeCompare(bv))
    .map(([k, v]) => `${k}=${v}`).join("&");
const xmlDecode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? xmlDecode(m[1]) : undefined;
};
const blocks = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "g"))].map(m => m[1]);

export class B2S3 {
  private readonly endpoint: URL;
  constructor(private readonly config: B2Config, private readonly fetcher: typeof fetch = fetch) {
    this.endpoint = new URL(config.endpoint);
    if (this.endpoint.protocol !== "https:") throw new Error("B2 endpoint must use HTTPS");
    if (!config.region || !config.keyId || !config.applicationKey) throw new Error("B2 credentials and region are required");
  }

  private async request(bucket: string, key: string | undefined, method: string, query: Record<string, string> = {}, headers: Record<string, string> = {}, range?: string) {
    const path = `/${awsEncode(bucket)}${key === undefined ? "" : "/" + key.split("/").map(awsEncode).join("/")}`;
    const qs = canonicalQuery(query);
    const url = new URL(this.endpoint.origin + path + (qs ? "?" + qs : ""));
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const date = amzDate.slice(0, 8);
    const payloadHash = await sha256("");
    const normalized: Record<string, string> = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    if (range) normalized.range = range;
    normalized.host = this.endpoint.host;
    normalized["x-amz-content-sha256"] = payloadHash;
    normalized["x-amz-date"] = amzDate;
    const names = Object.keys(normalized).sort();
    const canonicalHeaders = names.map(k => `${k}:${normalized[k].trim().replace(/\s+/g, " ")}\n`).join("");
    const signedHeaders = names.join(";");
    const canonicalRequest = [method, path, qs, canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = `${date}/${this.config.region}/s3/aws4_request`;
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256(canonicalRequest)].join("\n");
    const kDate = await hmac(encoder.encode("AWS4" + this.config.applicationKey), date);
    const kRegion = await hmac(kDate, this.config.region);
    const kService = await hmac(kRegion, "s3");
    const kSigning = await hmac(kService, "aws4_request");
    const signature = hex(await hmac(kSigning, toSign));
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.config.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const fetchHeaders = new Headers(headers);
    if (range) fetchHeaders.set("range", range);
    fetchHeaders.set("x-amz-content-sha256", payloadHash);
    fetchHeaders.set("x-amz-date", amzDate);
    fetchHeaders.set("authorization", authorization);
    const response = await this.fetcher(url, { method, headers: fetchHeaders });
    if (!response.ok && response.status !== 404) {
      const body = (await response.text()).slice(0, 500);
      throw new Error(`B2 S3 ${method} failed (${response.status}): ${body}`);
    }
    return response;
  }

  async headObject(bucket: string, key: string) {
    const response = await this.request(bucket, key, "HEAD");
    if (response.status === 404) return null;
    return { size: Number(response.headers.get("content-length") ?? 0), etag: response.headers.get("etag") ?? undefined };
  }
  async getRange(bucket: string, key: string, start: number, end: number) {
    const response = await this.request(bucket, key, "GET", {}, {}, `bytes=${start}-${end}`);
    if (response.status === 404) return null;
    return new Uint8Array(await response.arrayBuffer());
  }
  async deleteObject(bucket: string, key: string) {
    const response = await this.request(bucket, key, "DELETE");
    if (!response.ok && response.status !== 404) throw new Error(`B2 delete failed: ${response.status}`);
  }
  async listObjects(bucket: string, prefix = "", continuationToken?: string, maxKeys = 500): Promise<ObjectPage> {
    const query: Record<string, string> = { "list-type": "2", "max-keys": String(maxKeys) };
    if (prefix) query.prefix = prefix;
    if (continuationToken) query["continuation-token"] = continuationToken;
    const response = await this.request(bucket, undefined, "GET", query);
    const xml = await response.text();
    const objects = blocks(xml, "Contents").map(x => ({
      key: tag(x, "Key") ?? "", size: Number(tag(x, "Size") ?? 0),
      lastModified: tag(x, "LastModified") ?? "", etag: tag(x, "ETag"),
    })).filter(x => x.key);
    return { objects, truncated: tag(xml, "IsTruncated") === "true", nextToken: tag(xml, "NextContinuationToken") };
  }
  async listObjectVersions(bucket: string, prefix: string, keyMarker?: string, versionIdMarker?: string, maxKeys = 500): Promise<VersionPage> {
    const query: Record<string, string> = { versions: "", prefix, "max-keys": String(maxKeys) };
    if (keyMarker) query["key-marker"] = keyMarker;
    if (versionIdMarker) query["version-id-marker"] = versionIdMarker;
    const response = await this.request(bucket, undefined, "GET", query);
    const xml = await response.text();
    const versions = blocks(xml, "Version").map(x => ({
      key: tag(x, "Key") ?? "", versionId: tag(x, "VersionId") ?? "",
      isLatest: tag(x, "IsLatest") === "true", lastModified: tag(x, "LastModified") ?? "",
      size: Number(tag(x, "Size") ?? 0), deleteMarker: false,
    }));
    const markers = blocks(xml, "DeleteMarker").map(x => ({
      key: tag(x, "Key") ?? "", versionId: tag(x, "VersionId") ?? "",
      isLatest: tag(x, "IsLatest") === "true", lastModified: tag(x, "LastModified") ?? "",
      size: 0, deleteMarker: true,
    }));
    return { versions: [...versions, ...markers].filter(x => x.key && x.versionId), truncated: tag(xml, "IsTruncated") === "true",
      keyMarker: tag(xml, "NextKeyMarker"), versionIdMarker: tag(xml, "NextVersionIdMarker") };
  }
  async deleteObjectVersion(bucket: string, key: string, versionId: string) {
    const response = await this.request(bucket, key, "DELETE", { "versionId": versionId });
    if (!response.ok && response.status !== 404) throw new Error(`B2 version delete failed: ${response.status}`);
  }
}
