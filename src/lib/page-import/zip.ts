import { IMPORT_LIMITS, type ImportLimits } from "./limits";

/**
 * Dependency-free, streaming ZIP reader for chapter import. It never loads the archive into memory: it reads the end-of-central-directory
 * record and the central directory with Blob.slice(), then decompresses ONE entry at a time through DecompressionStream, counting real
 * output bytes (zip-bomb protection), checking the declared size and CRC-32, and never using entry names as file-system paths.
 */
export class ZipError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.name = "ZipError"; this.code = code; }
}
export type BlobLike = { size: number; slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer>; stream(): ReadableStream<Uint8Array> } };

export type ZipEntry = {
  name: string; rawName: Uint8Array; method: number; flags: number; crc: number; csize: number; usize: number; lho: number; isDir: boolean; symlink: boolean;
};
export type Skipped = { name: string; reason: "path_traversal" | "unsafe_name" | "encrypted" | "unsupported_method" | "zip64" | "symlink" | "duplicate" };
export type ZipDirectory = { entries: ZipEntry[]; skipped: Skipped[]; ignored: number };

const SIG_EOCD = 0x06054b50, SIG_CD = 0x02014b50, SIG_LOCAL = 0x04034b50, SIG_ZIP64_LOC = 0x07064b50;

/** Normalises and validates an entry name. Names are display/sort keys only. */
export function sanitizeEntryName(raw: string): { ok: true; name: string } | { ok: false; reason: "path_traversal" | "unsafe_name" } {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return { ok: false, reason: "unsafe_name" };
  let n = raw.normalize("NFC").replace(/\\/g, "/");
  if (n.startsWith("/") || /^[a-zA-Z]:/.test(n)) return { ok: false, reason: "path_traversal" };
  const segs = n.split("/");
  if (segs.some((s) => s === "..")) return { ok: false, reason: "path_traversal" };
  n = segs.filter((s, i) => s !== "." && (s !== "" || i === segs.length - 1)).join("/");
  if (!n || new TextEncoder().encode(n).length > IMPORT_LIMITS.maxNameBytes) return { ok: false, reason: "unsafe_name" };
  return { ok: true, name: n };
}

/** Entries that are never pages: macOS resource forks, dotfiles, thumbnail databases. */
export function isIgnorableName(name: string): boolean {
  const segs = name.split("/"); const base = segs[segs.length - 1].toLowerCase();
  return segs.includes("__MACOSX") || base.startsWith(".") || base === "thumbs.db" || base === "desktop.ini";
}

const lim = (l?: Partial<ImportLimits>): ImportLimits => ({ ...IMPORT_LIMITS, ...l });

export async function readZipDirectory(file: BlobLike, limits?: Partial<ImportLimits>): Promise<ZipDirectory> {
  const L = lim(limits);
  if (file.size < 22) throw new ZipError("not_zip", "This file is not a ZIP archive.");
  if (file.size > L.maxArchiveBytes) throw new ZipError("archive_too_large", `ZIP files can be at most ${Math.round(L.maxArchiveBytes / 1024 / 1024)} MB.`);
  const tailLen = Math.min(file.size, 22 + 65535);
  const tail = new Uint8Array(await file.slice(file.size - tailLen).arrayBuffer());
  const tdv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tdv.getUint32(i, true) === SIG_EOCD && i + 22 + tdv.getUint16(i + 20, true) === tail.length) { e = i; break; }
  }
  if (e < 0) throw new ZipError("not_zip", "This file is not a valid ZIP archive.");
  if (e >= 20 && tdv.getUint32(e - 20, true) === SIG_ZIP64_LOC) throw new ZipError("zip64", "ZIP64 archives are not supported. Split the chapter into smaller ZIP files.");
  const disk = tdv.getUint16(e + 4, true), cdDisk = tdv.getUint16(e + 6, true), onDisk = tdv.getUint16(e + 8, true), total = tdv.getUint16(e + 10, true);
  const cdSize = tdv.getUint32(e + 12, true), cdOff = tdv.getUint32(e + 16, true);
  if (disk !== 0 || cdDisk !== 0) throw new ZipError("multi_disk", "Multi-part ZIP archives are not supported.");
  if (total === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw new ZipError("zip64", "ZIP64 archives are not supported. Split the chapter into smaller ZIP files.");
  if (onDisk !== total) throw new ZipError("corrupt", "The ZIP archive is damaged.");
  if (total === 0) throw new ZipError("empty", "The ZIP archive is empty.");
  if (total > L.maxEntries) throw new ZipError("too_many_entries", `The archive has more than ${L.maxEntries} files.`);
  if (cdSize > L.maxCentralDirBytes) throw new ZipError("corrupt", "The ZIP archive is damaged.");
  const eocdAbs = file.size - tailLen + e;
  if (cdOff + cdSize > eocdAbs) throw new ZipError("corrupt", "The ZIP archive is damaged or incomplete.");

  const cd = new Uint8Array(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const entries: ZipEntry[] = [], skipped: Skipped[] = []; let ignored = 0, declaredTotal = 0, pos = 0;
  const seen = new Set<string>();
  const utf8 = new TextDecoder("utf-8", { fatal: false }), latin = new TextDecoder("latin1");
  for (let n = 0; n < total; n++) {
    if (pos + 46 > cd.length || dv.getUint32(pos, true) !== SIG_CD) throw new ZipError("corrupt", "The ZIP archive is damaged.");
    const made = dv.getUint16(pos + 4, true), flags = dv.getUint16(pos + 8, true), method = dv.getUint16(pos + 10, true), crc = dv.getUint32(pos + 16, true);
    const csize = dv.getUint32(pos + 20, true), usize = dv.getUint32(pos + 24, true), nlen = dv.getUint16(pos + 28, true), elen = dv.getUint16(pos + 30, true), clen = dv.getUint16(pos + 32, true);
    const ext = dv.getUint32(pos + 38, true), lho = dv.getUint32(pos + 42, true);
    if (pos + 46 + nlen + elen + clen > cd.length) throw new ZipError("corrupt", "The ZIP archive is damaged.");
    const rawName = cd.slice(pos + 46, pos + 46 + nlen);
    pos += 46 + nlen + elen + clen;
    const decoded = (flags & 0x800) ? utf8.decode(rawName) : latin.decode(rawName);
    const clean = sanitizeEntryName(decoded);
    if (!clean.ok) { skipped.push({ name: decoded.slice(0, 80), reason: clean.reason }); continue; }
    const name = clean.name;
    const isDir = name.endsWith("/") || (ext & 0x10) !== 0 && usize === 0;
    if (isDir) continue;
    if (isIgnorableName(name)) { ignored++; continue; }
    if (flags & 0x1 || flags & 0x40) { skipped.push({ name, reason: "encrypted" }); continue; }
    if (csize === 0xffffffff || usize === 0xffffffff || lho === 0xffffffff) { skipped.push({ name, reason: "zip64" }); continue; }
    const symlink = (made >> 8) === 3 && ((ext >>> 16) & 0xf000) === 0xa000;
    if (symlink) { skipped.push({ name, reason: "symlink" }); continue; }
    if (method !== 0 && method !== 8) { skipped.push({ name, reason: "unsupported_method" }); continue; }
    const key = name.toLowerCase();
    if (seen.has(key)) { skipped.push({ name, reason: "duplicate" }); continue; }   // two entries with one name: keep the first, never let the second shadow it
    seen.add(key);
    declaredTotal += usize;
    if (declaredTotal > L.maxTotalDeclaredBytes) throw new ZipError("bomb", "The archive expands to far more data than allowed.");
    entries.push({ name, rawName, method, flags, crc, csize, usize, lho, isDir: false, symlink: false });
  }
  return { entries, skipped, ignored };
}

// ── CRC-32 ──
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32Update = (crc: number, b: Uint8Array): number => { let c = crc; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return c >>> 0; };
export const crc32 = (b: Uint8Array): number => (crc32Update(0xffffffff, b) ^ 0xffffffff) >>> 0;

async function dataStart(file: BlobLike, entry: ZipEntry): Promise<number> {
  if (entry.lho + 30 > file.size) throw new ZipError("corrupt", "The ZIP archive is damaged.");
  const h = new Uint8Array(await file.slice(entry.lho, entry.lho + 30).arrayBuffer());
  const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
  if (dv.getUint32(0, true) !== SIG_LOCAL) throw new ZipError("corrupt", "The ZIP archive is damaged.");
  const nlen = dv.getUint16(26, true), elen = dv.getUint16(28, true);
  const name = new Uint8Array(await file.slice(entry.lho + 30, entry.lho + 30 + nlen).arrayBuffer());
  if (name.length !== entry.rawName.length || name.some((v, i) => v !== entry.rawName[i])) throw new ZipError("inconsistent", "The ZIP archive is inconsistent and was rejected.");
  const start = entry.lho + 30 + nlen + elen;
  if (start + entry.csize > file.size) throw new ZipError("truncated", "The ZIP archive is truncated.");
  return start;
}

async function open(file: BlobLike, entry: ZipEntry): Promise<ReadableStream<Uint8Array>> {
  const start = await dataStart(file, entry);
  const raw = file.slice(start, start + entry.csize).stream();
  if (entry.method === 0) { if (entry.csize !== entry.usize) throw new ZipError("corrupt", "The ZIP archive is damaged."); return raw; }
  return raw.pipeThrough(new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
}

/** Fully extracts one entry (at most one page in memory). Aborts the moment output exceeds the declared size or `maxBytes`. */
export async function extractEntry(file: BlobLike, entry: ZipEntry, opts: { maxBytes?: number; signal?: AbortSignal } = {}): Promise<Blob> {
  const max = Math.min(entry.usize, opts.maxBytes ?? IMPORT_LIMITS.maxPageBytes);
  if (entry.usize > (opts.maxBytes ?? IMPORT_LIMITS.maxPageBytes)) throw new ZipError("entry_too_large", `${entry.name} is larger than ${Math.round((opts.maxBytes ?? IMPORT_LIMITS.maxPageBytes) / 1024 / 1024)} MB.`);
  const reader = (await open(file, entry)).getReader();
  const parts: Uint8Array[] = []; let total = 0, crc = 0xffffffff;
  try {
    for (;;) {
      if (opts.signal?.aborted) throw new ZipError("aborted", "Cancelled.");
      let r: ReadableStreamReadResult<Uint8Array>;
      try { r = await reader.read(); } catch { throw new ZipError("corrupt_entry", `${entry.name} could not be decompressed.`); }
      if (r.done) break;
      total += r.value.length;
      if (total > max) throw new ZipError("size_exceeds_declared", `${entry.name} expands beyond its declared size.`);   // zip-bomb stop
      crc = crc32Update(crc, r.value); parts.push(r.value);
    }
  } catch (e) { await reader.cancel().catch(() => {}); throw e; }
  if (total !== entry.usize) throw new ZipError("size_mismatch", `${entry.name} does not match its declared size.`);
  if (((crc ^ 0xffffffff) >>> 0) !== entry.crc) throw new ZipError("crc_mismatch", `${entry.name} is corrupted (checksum mismatch).`);
  return new Blob(parts as BlobPart[]);
}

/** First `n` bytes of an entry without extracting the rest (used to sniff the real image type cheaply). */
export async function readEntryHead(file: BlobLike, entry: ZipEntry, n = 32): Promise<Uint8Array> {
  const reader = (await open(file, entry)).getReader(); const out = new Uint8Array(Math.min(n, entry.usize)); let got = 0;
  try {
    while (got < out.length) {
      let r: ReadableStreamReadResult<Uint8Array>;
      try { r = await reader.read(); } catch { throw new ZipError("corrupt_entry", `${entry.name} could not be decompressed.`); }
      if (r.done) break;
      const take = Math.min(r.value.length, out.length - got); out.set(r.value.subarray(0, take), got); got += take;
    }
  } finally { await reader.cancel().catch(() => {}); }
  return out.subarray(0, got);
}
