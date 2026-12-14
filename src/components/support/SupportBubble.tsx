"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  BODY_MAX, SUPPORT_CATEGORIES, SUPPORT_FILES_PER_MESSAGE, SUPPORT_FILE_MAX_BYTES, SUPPORT_FILE_TYPES, categoryLabel, parseTicketInput, statusLabel, supportErrorMessage,
  type SupportCategory, type SupportFileType,
} from "@/lib/support";
import { SupportAiChat } from "@/components/support/SupportAiChat";

type View = "home" | "categories" | "new" | "tickets" | "thread" | "ai";
type Ticket = { id: string; category: string; subject: string; status: string; updated_at: string; user_unread: boolean };
type Msg = { id: string; author_kind: string; body: string; created_at: string };
type Att = { id: string; message_id: string; file_name: string; mime_type: string };
type Saved = { open: boolean; view: View; category: SupportCategory | null; subject: string; body: string; ticketId: string | null };
const KEY = "m2m:support:v1";
const HIDE_ON = [/^\/read\//];            // never float over the reader; the footer "Help & Support" link still opens it

function load(): Saved {
  try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (v && typeof v === "object") return { open: !!v.open, view: v.view ?? "home", category: v.category ?? null, subject: String(v.subject ?? ""), body: String(v.body ?? ""), ticketId: v.ticketId ?? null }; } catch { /* ignore */ }
  return { open: false, view: "home", category: null, subject: "", body: "", ticketId: null };
}

/** Uploads files one by one: sign -> PUT (XHR, real progress) -> commit (server validates content). */
async function uploadFiles(ticketId: string, messageId: string, files: File[], onProgress: (label: string, pct: number) => void): Promise<string[]> {
  const errors: string[] = [];
  for (const f of files) {
    try {
      onProgress(f.name, 0);
      const s = await fetch("/api/support/attachment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticketId, type: f.type, size: f.size }) });
      const sj = await s.json(); if (!s.ok) throw new Error(sj.error ?? "Could not start upload.");
      await new Promise<void>((res, rej) => {
        const x = new XMLHttpRequest(); x.open("PUT", sj.url); x.setRequestHeader("Content-Type", f.type);
        x.upload.onprogress = (e) => e.lengthComputable && onProgress(f.name, Math.round((e.loaded / e.total) * 100));
        x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(new Error("Upload failed.")));
        x.onerror = () => rej(new Error("Network error during upload.")); x.send(f);
      });
      const c = await fetch("/api/support/attachment/commit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticketId, messageId, key: sj.key, type: f.type, name: f.name }) });
      const cj = await c.json(); if (!c.ok) throw new Error(cj.error ?? "Could not save the file.");
    } catch (e) { errors.push(`${f.name}: ${e instanceof Error ? e.message : "failed"}`); }
  }
  return errors;
}

function pickFiles(list: FileList | null, current: File[]): { files: File[]; error: string | null } {
  const next = [...current]; let error: string | null = null;
  for (const f of Array.from(list ?? [])) {
    if (!(SUPPORT_FILE_TYPES as readonly string[]).includes(f.type)) { error = `${f.name}: use JPEG, PNG, WebP, PDF or a text file.`; continue; }
    if (f.size > SUPPORT_FILE_MAX_BYTES) { error = `${f.name} is larger than 10 MB.`; continue; }
    if (next.length >= SUPPORT_FILES_PER_MESSAGE) { error = `At most ${SUPPORT_FILES_PER_MESSAGE} files per message.`; break; }
    next.push(f);
  }
  return { files: next, error };
}

export function SupportBubble() {
  const pathname = usePathname();
  const [s, setS] = useState<Saved>({ open: false, view: "home", category: null, subject: "", body: "", ticketId: null });
  const [ready, setReady] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [thread, setThread] = useState<{ t: Ticket; msgs: Msg[]; atts: Att[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const btn = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null);
  const patch = useCallback((p: Partial<Saved>) => setS((o) => { const n = { ...o, ...p }; try { sessionStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; }), []);

  useEffect(() => { setS(load()); setReady(true); }, []);
  useEffect(() => { const sb = supabaseBrowser(); sb.auth.getUser().then(({ data }) => setUid(data.user?.id ?? null)); const { data: sub } = sb.auth.onAuthStateChange((_e, sess) => setUid(sess?.user?.id ?? null)); return () => sub.subscription.unsubscribe(); }, []);
  useEffect(() => { const open = () => patch({ open: true }); window.addEventListener("m2m:open-support", open); return () => window.removeEventListener("m2m:open-support", open); }, [patch]);

  const refreshUnread = useCallback(async () => { if (!uid) return setUnread(0); const { data } = await supabaseBrowser().rpc("support_unread_count"); setUnread(Number(data) || 0); }, [uid]);
  useEffect(() => { refreshUnread(); const t = setInterval(() => document.visibilityState === "visible" && refreshUnread(), 60_000); return () => clearInterval(t); }, [refreshUnread]);

  const loadTickets = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabaseBrowser().from("support_tickets").select("id,category,subject,status,updated_at,user_unread").order("updated_at", { ascending: false }).limit(25);
    if (error) setNote({ ok: false, text: "Could not load your tickets." }); else setTickets((data ?? []) as Ticket[]);
  }, [uid]);
  const loadThread = useCallback(async (id: string, markRead = true) => {
    const sb = supabaseBrowser();
    const [t, m, a] = await Promise.all([
      sb.from("support_tickets").select("id,category,subject,status,updated_at,user_unread").eq("id", id).maybeSingle(),
      sb.from("support_messages").select("id,author_kind,body,created_at").eq("ticket_id", id).order("created_at"),
      sb.from("support_attachments").select("id,message_id,file_name,mime_type").eq("ticket_id", id),
    ]);
    if (!t.data) { setNote({ ok: false, text: "That ticket could not be found." }); patch({ view: "tickets", ticketId: null }); return; }
    setThread({ t: t.data as Ticket, msgs: (m.data ?? []) as Msg[], atts: (a.data ?? []) as Att[] });
    if (markRead && t.data.user_unread) { await sb.rpc("mark_support_ticket_read", { p_ticket: id }); refreshUnread(); }
  }, [patch, refreshUnread]);

  useEffect(() => { if (s.open && s.view === "tickets") loadTickets(); }, [s.open, s.view, loadTickets]);
  useEffect(() => {
    if (!(s.open && s.view === "thread" && s.ticketId)) return;
    loadThread(s.ticketId); const t = setInterval(() => document.visibilityState === "visible" && loadThread(s.ticketId!, false), 15_000); return () => clearInterval(t);
  }, [s.open, s.view, s.ticketId, loadThread]);
  useEffect(() => { if (s.open) panel.current?.focus(); }, [s.open, s.view]);

  const close = () => { patch({ open: false }); btn.current?.focus(); };
  const go = (view: View, extra: Partial<Saved> = {}) => { setNote(null); patch({ view, ...extra }); };

  async function submitTicket() {
    const p = parseTicketInput(s.category, s.subject, s.body);
    if (!p.ok) return setNote({ ok: false, text: p.error });
    setBusy(true); setNote(null);
    const sb = supabaseBrowser();
    const { data: tid, error } = await sb.rpc("create_support_ticket", { p_category: p.category, p_subject: p.subject, p_body: p.body });
    if (error || !tid) { setBusy(false); return setNote({ ok: false, text: supportErrorMessage(error) }); }
    let errs: string[] = [];
    if (files.length) {
      const { data: m } = await sb.from("support_messages").select("id").eq("ticket_id", tid as string).order("created_at").limit(1).maybeSingle();
      errs = m ? await uploadFiles(tid as string, m.id, files, (label, pct) => setProgress({ label, pct })) : ["Could not attach files."];
    }
    setProgress(null); setFiles([]); setBusy(false);
    patch({ subject: "", body: "", category: null, ticketId: tid as string, view: "thread" });
    setNote(errs.length ? { ok: false, text: `Ticket created, but some files failed: ${errs.join(" ")}` } : { ok: true, text: "Ticket created. We will reply here." });
  }

  async function sendReply() {
    if (!thread || !reply.trim()) return;
    setBusy(true); setNote(null);
    const sb = supabaseBrowser();
    const { data: mid, error } = await sb.rpc("add_support_reply", { p_ticket: thread.t.id, p_body: reply });
    if (error || !mid) { setBusy(false); return setNote({ ok: false, text: supportErrorMessage(error) }); }
    const errs = files.length ? await uploadFiles(thread.t.id, mid as string, files, (label, pct) => setProgress({ label, pct })) : [];
    setProgress(null); setFiles([]); setReply(""); setBusy(false);
    setNote(errs.length ? { ok: false, text: `Reply sent, but some files failed: ${errs.join(" ")}` } : { ok: true, text: "Reply sent." });
    loadThread(thread.t.id, false);
  }

  async function closeTicket() {
    if (!thread) return; setBusy(true);
    const { error } = await supabaseBrowser().rpc("close_support_ticket", { p_ticket: thread.t.id });
    setBusy(false); setNote(error ? { ok: false, text: supportErrorMessage(error) } : { ok: true, text: "Ticket closed." }); if (!error) loadThread(thread.t.id, false);
  }

  if (!ready) return null;
  const hidden = HIDE_ON.some((r) => r.test(pathname ?? ""));
  const filesUi = (
    <div className="mt-2">
      <label className="btn inline-block cursor-pointer text-sm">Attach screenshot or file
        <input type="file" hidden multiple accept={SUPPORT_FILE_TYPES.join(",")} onChange={(e) => { const r = pickFiles(e.target.files, files); setFiles(r.files); if (r.error) setNote({ ok: false, text: r.error }); e.target.value = ""; }} /></label>
      {files.length > 0 && <ul className="mt-2 space-y-1 text-xs">{files.map((f, i) => <li key={i} className="flex items-center justify-between gap-2"><span className="truncate">{f.name}</span>
        <button type="button" className="text-blue underline" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>Remove</button></li>)}</ul>}
      {progress && <div className="mt-2 text-xs" role="status"><span>Uploading {progress.label} {progress.pct}%</span><progress className="w-full" max={100} value={progress.pct} aria-label="Attachment upload progress" /></div>}
    </div>
  );
  const needSignIn = <p className="neu-in p-4 text-sm">Please <a className="text-blue underline" href={`/login?next=${encodeURIComponent(pathname ?? "/")}`}>sign in</a> to contact support.</p>;

  return (
    <>
      {!hidden && !s.open && (
        <button ref={btn} type="button" onClick={() => patch({ open: true })} aria-label={unread ? `Open M2M Help Center, ${unread} unread ticket updates` : "Open M2M Help Center"} aria-haspopup="dialog"
          className="neu fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full text-xl" style={{ bottom: "var(--dock-clear)" }}>
          <span aria-hidden>?</span>{unread > 0 && <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-red-500" aria-hidden />}
        </button>)}
      {s.open && (
        <div ref={panel} tabIndex={-1} role="dialog" aria-label="M2M Help Center" onKeyDown={(e) => e.key === "Escape" && close()}
          className="neu fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col overflow-hidden rounded-b-none bg-[var(--bg)] outline-none sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-h-[80dvh] sm:w-[400px] sm:rounded-b-3xl"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
          <header className="flex items-center gap-2 border-b border-[var(--lo)] px-4 py-3">
            {s.view !== "home" && <button type="button" className="btn text-sm" onClick={() => go(s.view === "thread" ? "tickets" : "home")} aria-label="Back">←</button>}
            <h2 className="flex-1 font-semibold">M2M Help Center</h2>
            <button type="button" className="btn text-sm" onClick={close} aria-label="Minimize Help Center">—</button>
          </header>
          <div className="flex-1 overflow-y-auto p-4" aria-busy={busy}>
            <p role="status" aria-live="polite" className={`mb-3 text-sm ${note ? (note.ok ? "text-green-600" : "text-red-500") : "sr-only"}`}>{note?.text ?? ""}</p>

            {s.view === "home" && (
              <div className="space-y-3">
                <p className="text-sm text-mute">How can we help?</p>
                <button type="button" className="neu block w-full p-4 text-left" onClick={() => go("ai")}><span className="font-semibold">AI Assistant</span><span className="block text-sm text-mute">Instant answers about M2M</span></button>
                <button type="button" className="neu block w-full p-4 text-left" onClick={() => go("categories")}><span className="font-semibold">Human Support</span><span className="block text-sm text-mute">Open a ticket and our team will reply</span></button>
                <button type="button" className="btn w-full text-sm" onClick={() => go("tickets")}>My tickets{unread > 0 && <span className="ml-2 rounded-full bg-red-500 px-2 text-xs text-white">{unread}</span>}</button>
              </div>)}

            {s.view === "categories" && (
              <div><p className="mb-3 text-sm text-mute">What is this about?</p>
                <ul className="grid gap-2">{SUPPORT_CATEGORIES.map(([k, l]) => <li key={k}><button type="button" className="neu block w-full px-4 py-3 text-left text-sm" onClick={() => go("new", { category: k })}>{l}</button></li>)}</ul></div>)}

            {s.view === "new" && (!uid ? needSignIn : (
              <form onSubmit={(e) => { e.preventDefault(); submitTicket(); }} className="space-y-3">
                <p className="text-sm"><span className="text-mute">Category:</span> <strong>{categoryLabel(s.category ?? "other")}</strong> <button type="button" className="text-blue underline" onClick={() => go("categories")}>change</button></p>
                <label className="block text-sm">Subject<input value={s.subject} onChange={(e) => patch({ subject: e.target.value })} maxLength={120} required className="neu-in mt-1 w-full px-3 py-2" /></label>
                <label className="block text-sm">Describe the problem<textarea value={s.body} onChange={(e) => patch({ body: e.target.value })} maxLength={BODY_MAX} rows={5} required className="neu-in mt-1 w-full px-3 py-2" /></label>
                {filesUi}
                <button className="btn w-full font-semibold" type="submit" disabled={busy}>{busy ? "Sending…" : "Send to support"}</button>
                <p className="text-xs text-mute">Do not include passwords or payment card numbers.</p>
              </form>))}

            {s.view === "tickets" && (!uid ? needSignIn : tickets === null ? <p className="text-sm text-mute" role="status">Loading…</p> :
              tickets.length === 0 ? <p className="neu-in p-4 text-sm text-mute">You have no tickets yet.</p> :
              <ul className="space-y-2">{tickets.map((t) => <li key={t.id}><button type="button" className="neu block w-full px-4 py-3 text-left" onClick={() => go("thread", { ticketId: t.id })}>
                <span className="flex items-center gap-2"><span className="flex-1 truncate font-medium">{t.subject}</span>{t.user_unread && <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-label="New reply" />}</span>
                <span className="text-xs text-mute">{categoryLabel(t.category)} · {statusLabel(t.status)}</span></button></li>)}</ul>)}

            {s.view === "thread" && (!thread ? <p className="text-sm text-mute" role="status">Loading…</p> : (
              <div className="space-y-3">
                <div><h3 className="font-semibold">{thread.t.subject}</h3><p className="text-xs text-mute">{categoryLabel(thread.t.category)} · <strong>{statusLabel(thread.t.status)}</strong></p></div>
                <ul className="space-y-3">{thread.msgs.map((m) => (
                  <li key={m.id} className={`rounded-2xl p-3 text-sm ${m.author_kind === "staff" ? "neu-in" : "neu"}`}>
                    <p className="text-xs text-mute">{m.author_kind === "staff" ? "M2M Support" : "You"} · {new Date(m.created_at).toLocaleString()}</p>
                    <p className="mt-1 whitespace-pre-line break-words">{m.body}</p>
                    {thread.atts.filter((a) => a.message_id === m.id).map((a) => <a key={a.id} className="mt-1 block text-xs text-blue underline" href={`/api/support/attachment/${a.id}`} target="_blank" rel="noopener noreferrer">📎 {a.file_name}</a>)}
                  </li>))}</ul>
                {thread.t.status === "closed" ? <p className="text-sm text-mute">This ticket is closed. Open a new ticket if you still need help.</p> : (
                  <form onSubmit={(e) => { e.preventDefault(); sendReply(); }} className="space-y-2">
                    <label className="block text-sm">Reply<textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={5000} rows={3} className="neu-in mt-1 w-full px-3 py-2" /></label>
                    {filesUi}
                    <div className="flex gap-2"><button className="btn flex-1 font-semibold" type="submit" disabled={busy || !reply.trim()}>{busy ? "Sending…" : "Send reply"}</button>
                      <button type="button" className="btn" disabled={busy} onClick={closeTicket}>Close ticket</button></div>
                  </form>)}
              </div>))}

            {s.view === "ai" && <SupportAiChat signedIn={!!uid} loginHref={`/login?next=${encodeURIComponent(pathname ?? "/")}`} onEscalate={(subject, body) => go("new", { category: "other", subject, body })} />}
          </div>
        </div>)}
    </>
  );
}

export function SupportFooterLink() {
  return <button type="button" className="underline" onClick={() => window.dispatchEvent(new Event("m2m:open-support"))}>Help &amp; Support</button>;
}
