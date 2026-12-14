import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, extractEntry, isIgnorableName, readEntryHead, readZipDirectory, sanitizeEntryName, ZipError } from "../src/lib/page-import/zip";
import { planZipPages } from "../src/lib/page-import/plan";
import { comparePaths, naturalCompare } from "../src/lib/page-import/natural-sort";
import { pageFileName, sniffImage } from "../src/lib/page-import/images";
import { inspectPdf, renderSize } from "../src/lib/page-import/pdf";
import { batches, movePage, removePage, replacePage } from "../src/lib/page-import/pages";

const PNG = (extra = 20) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: extra }, (_, i) => i)]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), 1, 2]);
type F = { name: string; data: Uint8Array; method?: 0 | 8; flags?: number; crc?: number; usize?: number; csize?: number; localName?: string; ext?: number; made?: number };

/** Minimal ZIP writer with knobs to forge malicious archives. */
function makeZip(files: F[], opts: { entriesOverride?: number; zip64Locator?: boolean } = {}): Blob {
  const parts: Buffer[] = []; const central: Buffer[] = []; let off = 0;
  for (const f of files) {
    const method = f.method ?? 8; const body = method === 8 ? deflateRawSync(f.data) : Buffer.from(f.data);
    const name = Buffer.from(f.name), lname = Buffer.from(f.localName ?? f.name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(f.flags ?? 0x800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(f.crc ?? crc32(f.data), 14); lh.writeUInt32LE(f.csize ?? body.length, 18); lh.writeUInt32LE(f.usize ?? f.data.length, 22); lh.writeUInt16LE(lname.length, 26);
    parts.push(lh, lname, body);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(f.made ?? 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(f.flags ?? 0x800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(f.crc ?? crc32(f.data), 16); ch.writeUInt32LE(f.csize ?? body.length, 20); ch.writeUInt32LE(f.usize ?? f.data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(f.ext ?? 0, 38); ch.writeUInt32LE(off, 42);
    central.push(ch, name); off += lh.length + lname.length + body.length;
  }
  const cd = Buffer.concat(central); const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0);
  const n = opts.entriesOverride ?? files.length; eocd.writeUInt16LE(n, 8); eocd.writeUInt16LE(n, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
  const loc = opts.zip64Locator ? (() => { const b = Buffer.alloc(20); b.writeUInt32LE(0x07064b50, 0); return b; })() : Buffer.alloc(0);
  return new Blob([Buffer.concat([...parts, cd, loc, eocd])]);
}
const code = async (p: Promise<unknown>) => { try { await p; return "no-error"; } catch (e) { return e instanceof ZipError ? e.code : `other:${(e as Error).message}`; } };

test("natural sort: numeric chunks, case, leading zeros, folders", () => {
  const sorted = ["page10.png", "Page2.png", "page1.png", "page02.png", "page9.png"].sort(naturalCompare);
  assert.deepEqual(sorted.slice(0, 1), ["page1.png"]); assert.deepEqual(sorted.slice(-2), ["page9.png", "page10.png"]);
  assert.ok(naturalCompare("2.png", "10.png") < 0); assert.ok(naturalCompare("a1b2", "a1b10") < 0); assert.equal(naturalCompare("x", "x"), 0);
  assert.deepEqual(["ch2/1.png", "ch10/1.png", "ch1/10.png", "ch1/2.png"].sort(comparePaths), ["ch1/2.png", "ch1/10.png", "ch2/1.png", "ch10/1.png"]);
});

test("zip: reads a normal archive, plans natural order, ignores junk", async () => {
  const z = makeZip([
    { name: "p10.png", data: PNG() }, { name: "p2.jpg", data: JPG }, { name: "p1.webp", data: WEBP }, { name: "readme.txt", data: new Uint8Array([104, 105]) },
    { name: "__MACOSX/._p1.png", data: PNG() }, { name: ".DS_Store", data: new Uint8Array([1]) }, { name: "Thumbs.db", data: new Uint8Array([1]) },
  ]);
  const dir = await readZipDirectory(z); const plan = planZipPages(dir);
  assert.deepEqual(plan.pages.map((p) => p.path), ["p1.webp", "p2.jpg", "p10.png"]); assert.equal(dir.ignored, 3); assert.equal(plan.nonImages, 1); assert.deepEqual(plan.errors, []);
  for (const p of plan.pages) { const b = new Uint8Array(await (await extractEntry(z, p.entry)).arrayBuffer()); assert.ok(sniffImage(b)); }
});

test("zip: stored and deflated entries both extract with CRC verified", async () => {
  const z = makeZip([{ name: "a.png", data: PNG(100), method: 0 }, { name: "b.png", data: PNG(100), method: 8 }]);
  const dir = await readZipDirectory(z);
  for (const e of dir.entries) assert.deepEqual(new Uint8Array(await (await extractEntry(z, e)).arrayBuffer()), PNG(100));
});

test("zip security: path traversal, absolute, drive letters, control chars are skipped, never used", async () => {
  const names = ["../evil.png", "/abs.png", "C:\\win.png", "a/../../b.png", "ok\u0000.png", "..\\x.png"];
  const z = makeZip([...names.map((name) => ({ name, data: PNG() })), { name: "good\\p1.png", data: PNG() }]);
  const dir = await readZipDirectory(z);
  assert.deepEqual(dir.entries.map((e) => e.name), ["good/p1.png"]);                          // backslashes normalised
  assert.equal(dir.skipped.length, names.length); assert.ok(dir.skipped.every((s) => ["path_traversal", "unsafe_name"].includes(s.reason)));
  assert.equal(sanitizeEntryName("a/./b/../c").ok, false); assert.equal(sanitizeEntryName("./a/b.png").ok && (sanitizeEntryName("./a/b.png") as { name: string }).name, "a/b.png");
  assert.equal(isIgnorableName("x/__MACOSX/y.png"), true); assert.equal(isIgnorableName("x/y.png"), false);
});

test("zip bomb: output beyond the declared size aborts immediately (bounded memory)", async () => {
  const big = new Uint8Array(20 * 1024 * 1024);                                               // 20 MB of zeros deflates to ~20 KB
  const z = makeZip([{ name: "bomb.png", data: big, usize: 1000, crc: 0 }]);
  const dir = await readZipDirectory(z);
  assert.equal(await code(extractEntry(z, dir.entries[0])), "size_exceeds_declared");
});

test("zip bomb: honest-but-huge and ratio checks reject at planning time, before any extraction", async () => {
  const z = makeZip([{ name: "huge.png", data: new Uint8Array(2 * 1024 * 1024) }, { name: "ok.png", data: PNG() }]);
  const p1 = planZipPages(await readZipDirectory(z), { maxPageBytes: 1024 * 1024 }); assert.match(p1.errors.join(" "), /larger than/);
  const p2 = planZipPages(await readZipDirectory(z));                                         // 2 MB of zeros -> ratio >> 50
  assert.match(p2.errors.join(" "), /compression ratio/); assert.deepEqual(p2.pages.map((p) => p.path), ["ok.png"]);
  const total = planZipPages(await readZipDirectory(makeZip([{ name: "a.png", data: PNG(5000) }, { name: "b.png", data: PNG(5000) }])), { maxTotalImageBytes: 6000 });
  assert.match(total.errors.join(" "), /add up to/);
  const decl = await code(readZipDirectory(makeZip([{ name: "x.png", data: PNG(), usize: 0xfffffff0 }, { name: "y.png", data: PNG(), usize: 0xfffffff0 }]), { maxTotalDeclaredBytes: 1024 }));
  assert.equal(decl, "bomb");
});

test("zip integrity: lying sizes, bad CRC, local/central name mismatch, truncation", async () => {
  const lie = makeZip([{ name: "a.png", data: PNG(100), usize: 5 }]);                          // declares fewer bytes than inflate produces
  assert.equal(await code(extractEntry(lie, (await readZipDirectory(lie)).entries[0])), "size_exceeds_declared");
  const short = makeZip([{ name: "a.png", data: PNG(100), usize: 500 }]);                      // declares more than inflate produces
  assert.equal(await code(extractEntry(short, (await readZipDirectory(short)).entries[0])), "size_mismatch");
  const bad = makeZip([{ name: "a.png", data: PNG(100), crc: 123 }]);
  assert.equal(await code(extractEntry(bad, (await readZipDirectory(bad)).entries[0])), "crc_mismatch");
  const mism = makeZip([{ name: "a.png", data: PNG(100), localName: "b.png" }]);
  assert.equal(await code(extractEntry(mism, (await readZipDirectory(mism)).entries[0])), "inconsistent");
  const stored = makeZip([{ name: "a.png", data: PNG(100), method: 0, csize: 5 }]);
  assert.notEqual(await code(extractEntry(stored, (await readZipDirectory(stored)).entries[0])), "no-error");
  const full = new Uint8Array(await makeZip([{ name: "a.png", data: PNG(100) }]).arrayBuffer());
  assert.equal(await code(readZipDirectory(new Blob([full.subarray(0, full.length - 10)]))), "not_zip");
  assert.equal(await code(readZipDirectory(new Blob([new Uint8Array(100)]))), "not_zip");
  assert.equal(await code(readZipDirectory(new Blob([new Uint8Array(5)]))), "not_zip");
});

test("zip limits: ZIP64, entry count, archive size, encryption, symlinks, duplicates, unsupported method", async () => {
  assert.equal(await code(readZipDirectory(makeZip([{ name: "a.png", data: PNG() }], { zip64Locator: true }))), "zip64");
  const many = makeZip(Array.from({ length: 12 }, (_, i) => ({ name: `p${i}.png`, data: PNG() })));
  assert.equal(await code(readZipDirectory(many, { maxEntries: 10 })), "too_many_entries");
  assert.equal(await code(readZipDirectory(many, { maxArchiveBytes: 100 })), "archive_too_large");
  const dir = await readZipDirectory(makeZip([
    { name: "enc.png", data: PNG(), flags: 0x801 }, { name: "link.png", data: PNG(), made: (3 << 8) | 20, ext: (0xa000 << 16) >>> 0 },
    { name: "dup.png", data: PNG() }, { name: "DUP.png", data: PNG(9) }, { name: "weird.png", data: PNG(), method: 8 }, { name: "ok.png", data: PNG() },
  ]));
  const reasons = Object.fromEntries(dir.skipped.map((s) => [s.name, s.reason]));
  assert.equal(reasons["enc.png"], "encrypted"); assert.equal(reasons["link.png"], "symlink"); assert.equal(reasons["DUP.png"], "duplicate");
  assert.deepEqual(dir.entries.map((e) => e.name).sort(), ["dup.png", "ok.png", "weird.png"]);
  assert.equal(await code(readZipDirectory(makeZip([{ name: "a.png", data: PNG() }], { entriesOverride: 0 }))), "empty");
});

test("zip: page cap and duplicate base names across folders", async () => {
  const z = makeZip(Array.from({ length: 5 }, (_, i) => ({ name: `d${i}/p.png`, data: PNG(i + 1) })).concat([{ name: "x/1.png", data: PNG() }]));
  const dir = await readZipDirectory(z); const plan = planZipPages(dir, { maxPages: 4 });
  assert.match(plan.errors.join(" "), /at most 4 can be imported/); assert.match(plan.warnings.join(" "), /share a name/);
  assert.equal(planZipPages(await readZipDirectory(makeZip([{ name: "n.txt", data: PNG() }]))).errors.length, 1);        // no images at all
});

test("zip: head read sniffs the real type without extracting everything; extension lies are caught", async () => {
  const z = makeZip([{ name: "fake.png", data: new Uint8Array(Buffer.from("<html>not an image</html>")) }, { name: "real.png", data: JPG }]);
  const dir = await readZipDirectory(z);
  assert.equal(sniffImage(await readEntryHead(z, dir.entries[0])), null); assert.equal(sniffImage(await readEntryHead(z, dir.entries[1])), "image/jpeg");
  assert.equal(pageFileName(0, "image/jpeg"), "page-001.jpg"); assert.equal(pageFileName(11, "image/webp"), "page-012.webp");
});

test("zip: cancellation stops extraction", async () => {
  const z = makeZip([{ name: "a.png", data: PNG(1000) }]); const ac = new AbortController(); ac.abort();
  assert.equal(await code(extractEntry(z, (await readZipDirectory(z)).entries[0], { signal: ac.signal })), "aborted");
});

test("zip: archives made by the real `zip` tool (data descriptors, folders) read and extract correctly", async (t) => {
  let ok = true; try { execFileSync("zip", ["-v"], { stdio: "ignore" }); } catch { ok = false; }
  if (!ok) return t.skip("zip CLI not available");
  const d = mkdtempSync(join(tmpdir(), "m2m-zip-")); mkdirSync(join(d, "ch1")); mkdirSync(join(d, "ch10"));
  writeFileSync(join(d, "ch1", "2.png"), PNG(300)); writeFileSync(join(d, "ch1", "10.png"), PNG(400)); writeFileSync(join(d, "ch10", "1.jpg"), JPG); writeFileSync(join(d, "notes.txt"), "x");
  execFileSync("zip", ["-qr", "out.zip", "."], { cwd: d });
  const buf = readFileSync(join(d, "out.zip")); const z = new Blob([buf]);
  const plan = planZipPages(await readZipDirectory(z));
  assert.deepEqual(plan.pages.map((p) => p.path), ["ch1/2.png", "ch1/10.png", "ch10/1.jpg"]); assert.deepEqual(plan.errors, []);
  assert.deepEqual(new Uint8Array(await (await extractEntry(z, plan.pages[1].entry)).arrayBuffer()), PNG(400));
});

test("pdf: structural inspection and render sizing", async () => {
  const pdf = (s: string) => new Blob([Buffer.from(s, "latin1")]);
  assert.equal((await inspectPdf(pdf("%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<< /Root 1 0 R >>\nstartxref\n9\n%%EOF\n"))).ok, true);
  const enc = await inspectPdf(pdf("%PDF-1.6\ntrailer << /Encrypt 5 0 R /Root 1 0 R >>\nstartxref\n9\n%%EOF")); assert.equal(!enc.ok && enc.code, "encrypted");
  assert.equal((await inspectPdf(pdf("%PDF-1.4\nbody without end")) as { code?: string }).code, "truncated");
  assert.equal((await inspectPdf(pdf("PK\u0003\u0004not a pdf")) as { code?: string }).code, "not_pdf");
  assert.equal((await inspectPdf(new Blob([])) as { code?: string }).code, "empty");
  assert.equal((await inspectPdf(pdf("%PDF-1.4 x %%EOF"), 5) as { code?: string }).code, "too_large");
  const a = renderSize(612, 792); assert.equal(a.width, 1600); assert.ok(Math.abs(a.scale - 1600 / 612) < 1e-9);
  const huge = renderSize(5000, 20000); assert.ok(huge.width * huge.height <= 16_000_000); assert.ok(huge.scale < 1);
  const small = renderSize(100, 100); assert.equal(small.scale, 3); assert.equal(renderSize(0, 0).width >= 1, true);
});

test("review list operations and batching", () => {
  assert.deepEqual(movePage([1, 2, 3, 4], 0, 2), [2, 3, 1, 4]); assert.deepEqual(movePage([1, 2], 5, 0), [1, 2]); assert.deepEqual(removePage([1, 2, 3], 1), [1, 3]);
  assert.deepEqual(replacePage(["a", "b"], 1, "z"), ["a", "z"]); assert.deepEqual(batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]); assert.deepEqual(batches([], 3), []);
});
