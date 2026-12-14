import { IMPORT_LIMITS } from "./limits";
import type { BlobLike } from "./zip";

export const PDF_RENDER = { targetWidth: 1600, maxScale: 3, maxPixels: 16_000_000, thumbWidth: 160, jpegQualities: [0.92, 0.85, 0.75, 0.6] as const } as const;

export type PdfCheck = { ok: true; version: string } | { ok: false; code: "empty" | "too_large" | "not_pdf" | "truncated" | "encrypted"; message: string };

/** Cheap structural check from the first and last bytes only (never reads the whole file). pdf.js does the real parsing later. */
export async function inspectPdf(file: BlobLike, maxBytes: number = IMPORT_LIMITS.maxPdfBytes): Promise<PdfCheck> {
  if (!file.size) return { ok: false, code: "empty", message: "This PDF is empty." };
  if (file.size > maxBytes) return { ok: false, code: "too_large", message: `PDF files can be at most ${Math.round(maxBytes / 1024 / 1024)} MB. Split the chapter into smaller PDFs.` };
  const latin = new TextDecoder("latin1");
  const head = latin.decode(await file.slice(0, 1024).arrayBuffer());
  const m = /%PDF-([12])\.(\d)/.exec(head);
  if (!m) return { ok: false, code: "not_pdf", message: "This file is not a PDF." };
  const tail = latin.decode(await file.slice(Math.max(0, file.size - 4096)).arrayBuffer());
  if (!tail.includes("%%EOF")) return { ok: false, code: "truncated", message: "This PDF looks incomplete or damaged." };
  if (/\/Encrypt\b/.test(tail)) return { ok: false, code: "encrypted", message: "Password-protected PDFs are not supported. Remove the password and try again." };
  return { ok: true, version: `${m[1]}.${m[2]}` };
}

/** Render size for one page: ~1600 px wide for readers, never above the canvas pixel limit (iOS Safari ~16.7 M px). */
export function renderSize(pageW: number, pageH: number, targetWidth: number = PDF_RENDER.targetWidth): { width: number; height: number; scale: number } {
  const w = Math.max(1, pageW), h = Math.max(1, pageH);
  let scale = Math.min(targetWidth / w, PDF_RENDER.maxScale);
  if (w * scale * h * scale > PDF_RENDER.maxPixels) scale = Math.sqrt(PDF_RENDER.maxPixels / (w * h));
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)), scale };
}
