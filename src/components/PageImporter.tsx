"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuraDropzone } from "@/components/AuraControls";
import { IMPORT_LIMITS } from "@/lib/page-import/limits";
import { extractEntry, readEntryHead, readZipDirectory, ZipError, type ZipEntry } from "@/lib/page-import/zip";
import { planZipPages } from "@/lib/page-import/plan";
import { pageFileName, sniffImage, type PageMime } from "@/lib/page-import/images";
import { inspectPdf } from "@/lib/page-import/pdf";
import { batches, movePage, removePage, replacePage } from "@/lib/page-import/pages";
import { makeThumbnail } from "@/lib/page-import/thumbnails";
import type { OpenPdf } from "@/lib/page-import/pdf-render";

type Src = { kind: "zip"; entry: ZipEntry } | { kind: "pdf"; pageNo: number } | { kind: "file"; file: File };
type P = { id: string; label: string; src: Src; status: "pending" | "ready" | "error" | "uploaded"; error?: string; thumb?: string };
const MAX_CHAPTER_PAGES = 300;
const MB = 1024 * 1024;

/** Import pages from a ZIP or PDF. Pages are extracted/rendered lazily and uploaded in small batches through the normal chapter upload path (same signed R2 URLs, privacy rules and worker validation). */
export function PageImporter({ onUploadBatch, existingCount, disabled, onBusyChange }: { onUploadBatch: (files: File[]) => Promise<boolean>; existingCount: number; disabled?: boolean; onBusyChange?: (b: boolean) => void }) {
  const [phase, setPhase] = useState<"idle" | "analyzing" | "review" | "uploading" | "done">("idle");
  const [pages, setPages] = useState<P[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [prog, setProg] = useState<{ label: string; done: number; total: number } | null>(null);
  const zipRef = useRef<Blob | null>(null); const pdfRef = useRef<OpenPdf | null>(null);
  const abort = useRef<AbortController | null>(null); const drag = useRef<number | null>(null);
  const cb = useRef(onUploadBatch); cb.current = onUploadBatch;
  const urls = useRef<Set<string>>(new Set());

  const reset = useCallback(async () => {
    abort.current?.abort(); abort.current = null;
    urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current.clear();                  // temporary storage cleanup
    await pdfRef.current?.destroy(); pdfRef.current = null; zipRef.current = null;
    setPages([]); setProblems([]); setNotes([]); setProg(null); setPhase("idle"); onBusyChange?.(false);
  }, [onBusyChange]);
  useEffect(() => () => { abort.current?.abort(); urls.current.forEach((u) => URL.revokeObjectURL(u)); void pdfRef.current?.destroy(); }, []);

  const patch = (id: string, v: Partial<P>) => setPages((l) => l.map((p) => (p.id === id ? { ...p, ...v } : p)));

  /** Turns one page source into an upload-ready File (at most one page in memory). */
  async function materialize(p: P, index: number, signal: AbortSignal): Promise<File> {
    let blob: Blob;
    if (p.src.kind === "file") blob = p.src.file;
    else if (p.src.kind === "zip") blob = await extractEntry(zipRef.current!, p.src.entry, { signal });
    else { const { renderPdfPage } = await import("@/lib/page-import/pdf-render"); blob = await renderPdfPage(pdfRef.current!, p.src.pageNo, { signal }); }
    const mime = sniffImage(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
    if (!mime) throw new Error("This is not a valid JPEG, PNG or WebP image.");
    if (blob.size > IMPORT_LIMITS.maxPageBytes) throw new Error("This page is larger than 15 MB.");
    return new File([blob], pageFileName(index, mime as PageMime), { type: mime });
  }

  async function thumbs(list: P[], signal: AbortSignal) {
    for (let i = 0; i < list.length && !signal.aborted; i++) {
      const p = list[i]; if (p.status !== "pending") continue;
      try {
        let blob: Blob;
        if (p.src.kind === "pdf") { const { renderPdfPage } = await import("@/lib/page-import/pdf-render"); blob = await renderPdfPage(pdfRef.current!, p.src.pageNo, { signal, width: 160 }); }
        else { const f = await materialize(p, i, signal); blob = f; }
        const url = await makeThumbnail(blob); if (signal.aborted) { URL.revokeObjectURL(url); return; }
        urls.current.add(url); patch(p.id, { thumb: url, status: "ready", error: undefined }); setProg({ label: "Preparing previews", done: i + 1, total: list.length });
      } catch (e) { if (signal.aborted) return; patch(p.id, { status: "error", error: e instanceof Error ? e.message : "Could not read this page." }); }
    }
    if (!signal.aborted) setProg(null);
  }

  async function choose(file: File | undefined) {
    if (!file || disabled) return;
    await reset(); setMsg(""); setPhase("analyzing");
    const ac = new AbortController(); abort.current = ac;
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const isZip = head[0] === 0x50 && head[1] === 0x4b, isPdf = String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
    try {
      let list: P[] = [];
      if (isZip) {
        const plan = planZipPages(await readZipDirectory(file));
        setNotes(plan.warnings); if (plan.errors.length) { setProblems(plan.errors); setPhase("idle"); return; }
        zipRef.current = file; list = plan.pages.map((p) => ({ id: p.id, label: p.path, src: { kind: "zip", entry: p.entry }, status: "pending" as const }));
      } else if (isPdf) {
        const { pdfImportAvailable, openPdf } = await import("@/lib/page-import/pdf-render");
        if (!(await pdfImportAvailable())) { setProblems(["PDF import is not installed on this server yet. Upload a ZIP of images or the images themselves."]); setPhase("idle"); return; }
        const chk = await inspectPdf(file); if (!chk.ok) { setProblems([chk.message]); setPhase("idle"); return; }
        const pdf = await openPdf(file); pdfRef.current = pdf;
        if (pdf.numPages > IMPORT_LIMITS.maxPages) { setProblems([`This PDF has ${pdf.numPages} pages; at most ${IMPORT_LIMITS.maxPages} can be imported at once. Split it into smaller PDFs.`]); await pdf.destroy(); pdfRef.current = null; setPhase("idle"); return; }
        list = Array.from({ length: pdf.numPages }, (_, i) => ({ id: `p${i + 1}`, label: `Page ${i + 1}`, src: { kind: "pdf" as const, pageNo: i + 1 }, status: "pending" as const }));
      } else { setProblems(["Choose a ZIP archive or a PDF file."]); setPhase("idle"); return; }
      if (existingCount + list.length > MAX_CHAPTER_PAGES) { setProblems([`A chapter can hold ${MAX_CHAPTER_PAGES} pages; this chapter has ${existingCount} and the import has ${list.length}.`]); setPhase("idle"); return; }
      setPages(list); setPhase("review"); void thumbs(list, ac.signal);
    } catch (e) { setProblems([e instanceof ZipError ? e.message : e instanceof Error ? e.message : "Could not read this file."]); setPhase("idle"); }
  }

  async function replace(i: number, file: File | undefined) {
    if (!file) return;
    const mime = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (!mime || file.size > IMPORT_LIMITS.maxPageBytes) return setMsg("Use a JPEG, PNG or WebP image up to 15 MB.");
    const p = pages[i]; setPages((l) => replacePage(l, i, { ...p, src: { kind: "file", file }, status: "pending", error: undefined, thumb: undefined }));
    try { const url = await makeThumbnail(file); urls.current.add(url); patch(p.id, { thumb: url, status: "ready" }); } catch (e) { patch(p.id, { status: "error", error: e instanceof Error ? e.message : "Unreadable image." }); }
  }
  async function retryPreview(i: number) {
    const p = pages[i]; patch(p.id, { status: "pending", error: undefined });
    const ac = abort.current ?? new AbortController(); abort.current = ac; await thumbs([{ ...p, status: "pending" }], ac.signal);
  }

  async function start() {
    const bad = pages.filter((p) => p.status === "error").length;
    if (bad) return setMsg(`${bad} page(s) have problems. Replace or remove them first.`);
    abort.current?.abort(); const ac = new AbortController(); abort.current = ac;
    setPhase("uploading"); onBusyChange?.(true); setMsg("");
    const todo = pages.map((p, i) => ({ p, i })).filter(({ p }) => p.status !== "uploaded");
    let done = pages.length - todo.length;
    try {
      for (const group of batches(todo, IMPORT_LIMITS.batchSize)) {
        if (ac.signal.aborted) throw new Error("Cancelled.");
        const files: File[] = [];
        for (const { p, i } of group) { setProg({ label: `Preparing page ${i + 1}`, done, total: pages.length }); files.push(await materialize(p, i, ac.signal)); }
        setProg({ label: `Uploading pages ${group[0].i + 1}–${group[group.length - 1].i + 1}`, done, total: pages.length });
        if (!(await cb.current(files))) throw new Error("Upload stopped. Fix the problem shown above, then press Continue.");
        done += group.length; group.forEach(({ p }) => patch(p.id, { status: "uploaded" }));      // order is preserved: batches are sequential and the server appends
      }
      setPhase("done"); setMsg(`${pages.length} pages added. They are validated before the chapter can be published.`); await reset(); setPhase("done");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Import failed."); setPhase("review"); }
    finally { setProg(null); onBusyChange?.(false); }
  }

  const uploaded = pages.filter((p) => p.status === "uploaded").length;
  return (
    <section className="mt-5" aria-label="Import pages from ZIP or PDF">
      {phase === "idle" || phase === "done" || phase === "analyzing" ? (
        <AuraDropzone onFiles={(f) => { void choose(Array.from(f)[0]); }} disabled={disabled || phase === "analyzing"} label={phase === "analyzing" ? "Reading file…" : "Import a ZIP or PDF (drop it here or tap to choose)"} accept=".zip,.pdf,application/zip,application/pdf" multiple={false} />
      ) : (
        <div className="neu-in p-4">
          <div className="flex flex-wrap items-center gap-3">
            <b className="text-sm">{pages.length} pages ready to review</b>
            <button type="button" className="btn ml-auto" onClick={() => void reset()} disabled={phase === "uploading" && !abort.current}>{phase === "uploading" ? "Cancel" : "Discard"}</button>
            <button type="button" className="btn font-semibold" disabled={phase === "uploading" || !pages.length} onClick={() => void start()}>{uploaded ? `Continue (${pages.length - uploaded} left)` : `Add ${pages.length} pages to chapter`}</button>
          </div>
          {prog && <div role="status" aria-live="polite" className="mt-3 text-xs"><span>{prog.label} · {prog.done}/{prog.total}</span><progress className="mt-1 w-full" max={prog.total} value={prog.done} aria-label="Import progress" /></div>}
          <ol className="mt-4 grid gap-2">
            {pages.map((p, i) => (
              <li key={p.id} draggable={phase === "review"} onDragStart={() => (drag.current = i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag.current !== null) setPages((l) => movePage(l, drag.current!, i)); drag.current = null; }} className="neu-sm flex items-center gap-3 p-2">
                <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-wash">{p.thumb && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.thumb} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0 flex-1 text-sm"><b>Page {i + 1}</b><span className="block truncate text-xs text-mute">{p.label}</span>
                  <span className={`block text-xs ${p.status === "error" ? "text-red-500" : "text-mute"}`} role={p.status === "error" ? "alert" : undefined}>{p.status === "error" ? p.error : p.status === "uploaded" ? "Uploaded" : p.status === "ready" ? "Ready" : "Preparing preview…"}</span></div>
                {phase === "review" && p.status !== "uploaded" && <>
                  {p.status === "error" && p.src.kind !== "file" && <button type="button" className="btn" onClick={() => void retryPreview(i)}>Retry</button>}
                  <button type="button" className="btn" aria-label={`Move page ${i + 1} up`} onClick={() => setPages((l) => movePage(l, i, i - 1))}>Up</button>
                  <button type="button" className="btn" aria-label={`Move page ${i + 1} down`} onClick={() => setPages((l) => movePage(l, i, i + 1))}>Down</button>
                  <label className="btn cursor-pointer">Replace<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void replace(i, f); }} /></label>
                  <button type="button" className="btn" aria-label={`Remove page ${i + 1}`} onClick={() => setPages((l) => removePage(l, i))}>Remove</button></>}
              </li>))}
          </ol>
        </div>)}
      {problems.length > 0 && <ul role="alert" className="mt-3 list-disc space-y-1 pl-5 text-sm text-red-500">{problems.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {notes.length > 0 && phase !== "idle" && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-mute">{notes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {msg && <p role="status" className="mt-3 text-sm">{msg}</p>}
      <p className="mt-2 text-xs text-mute">ZIP: JPEG, PNG or WebP pages, up to {IMPORT_LIMITS.maxPages} per import and 15 MB each. PDF pages are converted to images. Nothing is uploaded until you press Add.</p>
    </section>
  );
}
