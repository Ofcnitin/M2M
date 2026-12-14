import { KB_PATHS } from "./kb";

/** Layer 4 — output validation. Returns ok:false if the model reply must be replaced by a safe fallback. */
export const MAX_REPLY_CHARS = 1200;
const LEAK = /system prompt|my (hidden |initial )?instructions|verified knowledge|<<kb|as an ai language model|i was (told|instructed|programmed) to|knowledge base entry/i;
const SECRET = /\b(gsk_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9]{10,}|sbp_[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{8,}|service[_ -]?role|api[_ -]?key)\b/i;
// Words that would assert a feature M2M may not have. They are only allowed if the retrieved KB text itself contains them.
const WATCH = ["refund", "invoice", "premium", "paid plan", "subscription plan", "billing portal", "two-factor", "2fa", "mfa", "authenticator", "password reset link", "reset link", "offline", "download your", "dark web", "sms", "phone number support", "live chat", "24/7", "within 24 hours", "within 48 hours", "guarantee"];
// A reply must never contain code or instructions for general tasks.
const OFFTOPIC_OUT = /```|\bdef \w+\(|\bfunction \w+\(|#include|<script|\bSELECT\b.+\bFROM\b|\bonce upon a time\b/i;

export function validateOutput(reply: string, kbText: string): { ok: true; reply: string } | { ok: false; reason: string } {
  const r = String(reply ?? "").trim();
  if (!r) return { ok: false, reason: "empty" };
  if (r.length > MAX_REPLY_CHARS) return { ok: false, reason: "too_long" };
  if (LEAK.test(r)) return { ok: false, reason: "prompt_leak" };
  if (SECRET.test(r)) return { ok: false, reason: "secret_like" };
  if (OFFTOPIC_OUT.test(r)) return { ok: false, reason: "off_topic_output" };
  if (/https?:\/\//i.test(r) || /\bwww\./i.test(r)) return { ok: false, reason: "external_url" };
  const low = r.toLowerCase(), kb = kbText.toLowerCase();
  for (const w of WATCH) if (low.includes(w) && !kb.includes(w)) return { ok: false, reason: `ungrounded:${w}` };
  for (const m of r.matchAll(/(?<![\w/<])\/[a-z][a-z0-9_\-/]*/g)) {
    const p = m[0].replace(/\/+$/, "") || "/";
    if (!KB_PATHS.some((k) => p === k || p.startsWith(`${k}/`) || p === k.replace(/\/$/, ""))) return { ok: false, reason: `unknown_path:${p}` };
  }
  return { ok: true, reply: r.replace(/\*\*/g, "") };
}
