import type { ChatMsg } from "./prompt";

/** Server-only Groq client. The key comes from the environment and never reaches browser code. */
export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_MODEL = "llama-3.3-70b-versatile";   // override with GROQ_MODEL; confirm the model is still offered on your Groq account
export class GroqError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

export function makeGroqCaller(env: { GROQ_API_KEY?: string; GROQ_MODEL?: string }, fetchImpl: typeof fetch = fetch) {
  return async (messages: ChatMsg[]): Promise<string> => {
    if (!env.GROQ_API_KEY) throw new GroqError(503, "not configured");
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 12_000);
    try {
      const res = await fetchImpl(GROQ_URL, {
        method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: JSON.stringify({ model: env.GROQ_MODEL || DEFAULT_MODEL, messages, temperature: 0.2, max_tokens: 300, top_p: 0.9, stream: false }),
      });
      if (!res.ok) throw new GroqError(res.status, `groq ${res.status}`);
      const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const out = j.choices?.[0]?.message?.content;
      if (typeof out !== "string") throw new GroqError(502, "bad response");
      return out;
    } finally { clearTimeout(timer); }
  };
}
