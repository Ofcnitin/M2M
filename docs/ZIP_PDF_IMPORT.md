# ZIP and PDF chapter import (priority 5)

Status: **ZIP import implemented and library-tested; PDF import implemented but unverified; UI not browser-tested.** No database change (no migration).

## Design
The importer sits in front of the **existing** chapter upload path. It produces ordinary JPEG/PNG/WebP `File`s and hands them, in small batches, to `ChapterBuilder.upload()`, i.e. `POST /api/uploads/sign` -> DB-minted slots (`register_chapter_assets`) -> signed PUT to R2 (public or private bucket by the series' rating, fail-closed) -> queue -> Worker validation (magic bytes + dimensions) -> `ready`. Privacy classes, signed media, rate limits and the 15 MB/300-page limits are therefore unchanged, and every imported page is validated server-side exactly like a hand-uploaded one. Pages are uploaded in sequential batches of 8 and the server appends, so order is preserved.

Nothing is uploaded until the creator presses **Add pages**. Memory is bounded: the ZIP/PDF is never read whole; at most one page (extraction) or one batch of 8 (upload) is in memory; thumbnails are 160 px object URLs that are revoked on discard/unmount/finish.

## ZIP (`src/lib/page-import/zip.ts`, `plan.ts`)
Own dependency-free reader: reads the end-of-central-directory + central directory with `Blob.slice()`, extracts one entry at a time through `DecompressionStream("deflate-raw")`.
- Limits (limits.ts): archive 500 MB; 1000 entries; 200 pages; 15 MB per page; 1 GB of pages; 2 GB declared in total; compression ratio <= 50:1 for entries over 64 KB.
- Rejected/skipped: path traversal (`..`, absolute, drive letters), control characters, over-long names, encrypted entries, symlinks, ZIP64, multi-disk, unsupported methods, duplicate names (first wins), non-images (ignored, counted), `__MACOSX`, dotfiles, `Thumbs.db`.
- Bomb protection: real output bytes are counted while inflating and the stream is cancelled as soon as they exceed the declared size (so a forged header cannot expand), then size and CRC-32 must match exactly; local-header name must equal the central-directory name; truncated archives are detected.
- File types come from magic bytes, never from the extension. Entry names are display/sort keys only; nothing is written to a file system.
- Natural numeric sort that is path-aware (`ch1/2` < `ch1/10` < `ch2/1`, case-insensitive, leading zeros ignored); same base name in different folders is kept and flagged.
- Unit tests `tests/page-import.test.ts`: 14/14 in the sandbox, including an archive produced by the real `zip` tool (data descriptors, folders) and forged archives (traversal, bomb, lying sizes, bad CRC, name mismatch, truncation, ZIP64, symlink, encryption, duplicates).

## PDF (`pdf.ts`, `pdf-render.ts`)
- Structural pre-check from the first/last bytes only (header, `%%EOF`, `/Encrypt`), 200 MB cap, 200 pages max.
- Rendering uses **pdf.js**, which is *optional and self-hosted*: it is not in `package.json` (I cannot update `package-lock.json` offline, and adding it unlocked would break `npm ci`). To enable: `npm install pdfjs-dist@^4.10.38 --save`, `npm run vendor:pdfjs`, commit `public/vendor/pdfjs/`. Without it the importer says "PDF import is not installed" and everything else keeps working. The AI support KB says the same.
- Each page is rendered to a canvas at ~1600 px wide (never above 16 M pixels, the iOS canvas limit) and encoded as JPEG, lowering quality until <= 15 MB. The file is read lazily through `PDFDataRangeTransport` over `Blob.slice`, `isEvalSupported:false`, XFA off.
- **Unverified:** written against the pdf.js 4.x API from memory, never run in a browser. Rendering fidelity, memory on phones and very large PDFs must be tested on real devices.

## UI (`src/components/PageImporter.tsx`)
Drag-and-drop or choose; analysis with errors/warnings; preview list with Up/Down (keyboard accessible), drag reorder, Replace (one page), Remove; per-page error and Retry; progress (`role=status`, `<progress>`); Cancel/Discard; "Continue" after a stopped upload resumes from the first page not uploaded. `beforeunload` warning while importing.

## Not done / honest limits
- Extraction and rendering happen **in the browser**, asynchronously with native streams, not in a server-side job queue. There is no server-side ZIP/PDF processing, no import-job table and no resumable import across page reloads. A server worker for PDFs (for weak devices) is not built.
- Server-side protection against archive attacks is limited to the existing per-image checks: the server never sees the archive.
- No e2e/browser tests, no real-device tests, no large-file (>100 MB) measurements.
- A failed batch leaves already-uploaded pages in the chapter (marked Uploaded); a PUT that fails inside a batch is handled by the existing per-image Retry in the chapter list.
