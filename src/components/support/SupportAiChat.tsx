"use client";
import { useEffect, useRef, useState } from "react";

type M = { role: "user" | "assistant"; content: string };
type Draft = { subject: string; body: string };
const KEY = "m2m:support:ai:v1";

/** Chat view inside the Support Bubble. Sends only the new message + conversation id; the server owns the history. */
export function SupportAiChat({ signedIn, loginHref, onEscalate }: { signedIn: boolean; loginHref: string; onEscalate: (subject: string, body: string) => void }) {
  const [msgs, setMsgs] = useState<M[]>([]);
  const [cid, setCid] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const hydrated = useRef(false);

  useEffect(() => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (v) { setMsgs(Array.isArray(v.msgs) ? v.msgs.slice(-30) : []); setCid(typeof v.cid === "string" ? v.cid : null); } } catch { /* ignore */ } hydrated.current = true; }, []);
  useEffect(() => { if (hydrated.current) try { sessionStorage.setItem(KEY, JSON.stringify({ msgs: msgs.slice(-30), cid })); } catch { /* ignore */ } end.current?.scrollIntoView?.({ block: "end" }); }, [msgs, cid]);

  async function send() {
    const text = input.trim(); if (!text || busy) return;
    setInput(""); setError(null); setDraft(null); setBusy(true);
    setMsgs((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/support/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: cid, message: text }) });
      if (res.status === 401) throw new Error("Please sign in to use the AI assistant.");
      if (!res.ok || !res.body) throw new Error("The assistant could not be reached. You can open a ticket instead.");
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (\w+)/.exec(block)?.[1]; const data = /\ndata: (.*)$/s.exec(block)?.[1]; if (!ev || !data) continue;
          const j = JSON.parse(data);
          if (ev === "meta") { if (j.conversationId) setCid(j.conversationId); if (j.escalate && j.draft) setDraft(j.draft); }
          if (ev === "delta") setMsgs((m) => { const c = [...m]; const last = c[c.length - 1]; c[c.length - 1] = { ...last, content: last.content + j.text }; return c; });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setMsgs((m) => (m[m.length - 1]?.role === "assistant" && !m[m.length - 1].content ? m.slice(0, -1) : m));
    } finally { setBusy(false); }
  }

  if (!signedIn) return <p className="neu-in p-4 text-sm">Please <a className="text-blue underline" href={loginHref}>sign in</a> to chat with the AI assistant.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-mute">I only answer questions about M2M. Answers can be wrong, so check anything important. Never share passwords or card numbers.</p>
      <div role="log" aria-live="polite" aria-label="AI assistant conversation" className="space-y-2">
        {msgs.length === 0 && <p className="neu-in p-3 text-sm text-mute">Ask about your account, profile, reading, uploads or creator tools.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`max-w-[92%] whitespace-pre-line break-words rounded-2xl p-3 text-sm ${m.role === "user" ? "neu ml-auto" : "neu-in"}`}>
            <span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>{m.content || (busy && i === msgs.length - 1 ? "…" : "")}
          </div>))}
        <div ref={end} />
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      {draft && <button type="button" className="btn text-sm font-semibold" onClick={() => onEscalate(draft.subject, draft.body)}>Create a support ticket from this chat</button>}
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
        <label className="sr-only" htmlFor="ai-input">Message the AI assistant</label>
        <input id="ai-input" value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} autoComplete="off" placeholder="Type your question…" className="neu-in min-w-0 flex-1 px-3 py-2" />
        <button className="btn font-semibold" type="submit" disabled={busy || !input.trim()}>{busy ? "…" : "Send"}</button>
      </form>
      <button type="button" className="text-left text-sm text-blue underline" onClick={() => onEscalate("Help needed", msgs.length ? `I asked the AI assistant and still need help.\n\n${msgs.slice(-4).map((m) => `${m.role === "user" ? "Me" : "AI assistant"}: ${m.content.replace(/\s+/g, " ").slice(0, 300)}`).join("\n")}` : "")}>Talk to a human instead</button>
    </div>
  );
}
