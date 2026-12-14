/** Limits for ZIP/PDF chapter import. Page-level limits mirror the server's (15 MB per image, JPEG/PNG/WebP, 300 per chapter). */
export const IMPORT_LIMITS = {
  maxArchiveBytes: 500 * 1024 * 1024,          // the ZIP file itself
  maxPdfBytes: 200 * 1024 * 1024,
  maxEntries: 1000,                             // central directory entries (all files, incl. ignored)
  maxCentralDirBytes: 4 * 1024 * 1024,
  maxPageBytes: 15 * 1024 * 1024,               // one decompressed image (same cap as /api/uploads/sign)
  maxTotalImageBytes: 1024 * 1024 * 1024,       // sum of declared sizes of all pages
  maxTotalDeclaredBytes: 2 * 1024 * 1024 * 1024,// sum over every entry: refuses archives that hide a bomb in non-image entries
  maxRatio: 50,                                 // decompressed / compressed for entries over 64 KB (images are already compressed)
  maxPages: 200,                                // per import; a chapter holds at most 300 pages in total
  maxNameBytes: 255,
  batchSize: 8,                                 // pages materialised in memory at once while uploading
} as const;
export type ImportLimits = { -readonly [K in keyof typeof IMPORT_LIMITS]: number };
