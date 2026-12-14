import { IMPORT_LIMITS, type ImportLimits } from "./limits";
import { imageExtension } from "./images";
import { comparePaths } from "./natural-sort";
import type { Skipped, ZipDirectory, ZipEntry } from "./zip";

export type PlannedPage = { id: string; path: string; entry: ZipEntry };
export type ZipPlan = { pages: PlannedPage[]; ignored: number; nonImages: number; errors: string[]; warnings: string[]; skipped: Skipped[] };

const REASON: Record<Skipped["reason"], string> = {
  path_traversal: "unsafe path", unsafe_name: "unsafe file name", encrypted: "password-protected", unsupported_method: "unsupported compression",
  zip64: "ZIP64 entry", symlink: "symbolic link", duplicate: "duplicate name",
};

/** Turns a validated ZIP directory into an ordered page list: image entries only, natural order, with every limit enforced before any extraction. */
export function planZipPages(dir: ZipDirectory, limits?: Partial<ImportLimits>): ZipPlan {
  const L = { ...IMPORT_LIMITS, ...limits };
  const errors: string[] = [], warnings: string[] = []; let nonImages = 0, total = 0;
  const pages: PlannedPage[] = [];
  for (const e of dir.entries) {
    if (!imageExtension(e.name)) { nonImages++; continue; }
    if (e.usize === 0) { warnings.push(`${e.name} is empty and was skipped.`); continue; }
    if (e.usize > L.maxPageBytes) { errors.push(`${e.name} is larger than ${Math.round(L.maxPageBytes / 1024 / 1024)} MB.`); continue; }
    if (e.method === 8 && e.usize > 65536 && e.csize > 0 && e.usize / e.csize > L.maxRatio) { errors.push(`${e.name} has a suspicious compression ratio and was rejected.`); continue; }
    total += e.usize;
    pages.push({ id: "", path: e.name, entry: e });
  }
  if (total > L.maxTotalImageBytes) errors.push(`The pages add up to more than ${Math.round(L.maxTotalImageBytes / 1024 / 1024)} MB.`);
  pages.sort((a, b) => comparePaths(a.path, b.path));
  pages.forEach((p, i) => { p.id = `z${i}`; });
  if (pages.length > L.maxPages) errors.push(`This archive has ${pages.length} pages; at most ${L.maxPages} can be imported at once. Split it into two ZIP files.`);
  const base = new Map<string, number>();
  for (const p of pages) { const b = p.path.split("/").pop()!.toLowerCase(); base.set(b, (base.get(b) ?? 0) + 1); }
  if ([...base.values()].some((c) => c > 1)) warnings.push("Some files share a name in different folders. They are kept and ordered by folder, then name.");
  if (nonImages) warnings.push(`${nonImages} non-image file(s) were ignored.`);
  for (const s of dir.skipped) warnings.push(`Skipped "${s.name}" (${REASON[s.reason]}).`);
  if (!pages.length && !errors.length) errors.push("No JPEG, PNG or WebP images were found in this ZIP.");
  return { pages, ignored: dir.ignored, nonImages, errors, warnings, skipped: dir.skipped };
}
