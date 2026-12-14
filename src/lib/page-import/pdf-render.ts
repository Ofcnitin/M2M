import { IMPORT_LIMITS } from "./limits";
import { PDF_RENDER, renderSize } from "./pdf";

/**
 * Browser-only PDF page rendering with pdf.js. pdf.js is NOT bundled: it is an optional, self-hosted asset under /vendor/pdfjs
 * (copied from the `pdfjs-dist` package by `npm run vendor:pdfjs`), loaded at runtime with a native dynamic import. If the files are
 * missing, PDF import reports itself unavailable and ZIP/image upload keep working. The file is read lazily with HTTP-range-style
 * requests (PDFDataRangeTransport over Blob.slice), so a large PDF is never held in memory as a whole.
 * UNVERIFIED: written against the pdf.js 4.x API without being run in a browser.
 */
export const PDFJS_BASE = "/vendor/pdfjs";
let lib: Promise<any> | null = null;
const load = (): Promise<any> => (lib ??= import(/* webpackIgnore: true */ /* @vite-ignore */ `${PDFJS_BASE}/pdf.min.mjs`).then((m: any) => { m.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`; return m; }));

export async function pdfImportAvailable(): Promise<boolean> {
  try { return (await fetch(`${PDFJS_BASE}/pdf.min.mjs`, { method: "HEAD", cache: "no-store" })).ok; } catch { return false; }
}

export type OpenPdf = { numPages: number; doc: any; destroy(): Promise<void> };
export async function openPdf(file: Blob): Promise<OpenPdf> {
  const pdfjs = await load();
  const initial = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  const transport = new pdfjs.PDFDataRangeTransport(file.size, initial);
  transport.requestDataRange = (begin: number, end: number) => { file.slice(begin, end).arrayBuffer().then((b) => transport.onDataRange(begin, new Uint8Array(b))); };
  const task = pdfjs.getDocument({ range: transport, length: file.size, disableAutoFetch: true, disableStream: true, isEvalSupported: false, enableXfa: false });
  const doc = await task.promise;
  return { numPages: doc.numPages, doc, destroy: async () => { try { await task.destroy(); } catch { /* already gone */ } } };
}

/** Renders one page to a JPEG blob (<= 15 MB, lowering quality if needed). Memory use is one canvas at a time. */
export async function renderPdfPage(pdf: OpenPdf, pageNo: number, opts: { width?: number; signal?: AbortSignal; maxBytes?: number } = {}): Promise<Blob> {
  if (opts.signal?.aborted) throw new Error("Cancelled.");
  const page = await pdf.doc.getPage(pageNo);
  try {
    const base = page.getViewport({ scale: 1 });
    const size = renderSize(base.width, base.height, opts.width ?? PDF_RENDER.targetWidth);
    const viewport = page.getViewport({ scale: size.scale });
    const canvas = document.createElement("canvas"); canvas.width = size.width; canvas.height = size.height;
    const ctx = canvas.getContext("2d", { alpha: false }); if (!ctx) throw new Error("This browser cannot render PDF pages.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size.width, size.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const max = opts.maxBytes ?? IMPORT_LIMITS.maxPageBytes; let blob: Blob | null = null;
    for (const q of PDF_RENDER.jpegQualities) {
      blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
      if (blob && blob.size <= max) break;
    }
    canvas.width = 0; canvas.height = 0;
    if (!blob || blob.size > max) throw new Error(`Page ${pageNo} is too large to import.`);
    return blob;
  } finally { page.cleanup(); }
}
