import { classifyInput, REPLIES, type ReplyKey } from "./guard";
import { retrieve } from "./retrieve";
import { redact } from "./redact";
import { buildMessages, buildSystemPrompt, type ChatMsg } from "./prompt";
import { validateOutput } from "./validate";

export type Outcome = "answered" | "refused" | "injection" | "private_data" | "privileged" | "human" | "greeting" | "no_kb" | "unavailable" | "blocked_output";
export type Turn = { role: "user" | "assistant"; content: string };
export type PipelineResult = { outcome: Outcome; reply: string; escalate: boolean; draft?: { subject: string; body: string }; sources: string[]; redacted: boolean; userText: string };
export type CallModel = (messages: ChatMsg[]) => Promise<string>;

const canned = (key: ReplyKey, outcome: Outcome, escalate: boolean, userText: string, redacted: boolean, history: Turn[]): PipelineResult =>
  ({ outcome, reply: REPLIES[key], escalate, sources: [], redacted, userText, draft: escalate ? makeDraft(userText, history) : undefined });

/** Summary handed to the human-support form (already redacted; the user edits it before sending). */
export function makeDraft(userText: string, history: Turn[]): { subject: string; body: string } {
  const firstUser = history.find((t) => t.role === "user")?.content ?? userText;
  const subject = (firstUser || "Help needed").replace(/\s+/g, " ").slice(0, 80);
  const lines = [...history.slice(-4), { role: "user" as const, content: userText }].map((t) => `${t.role === "user" ? "Me" : "AI assistant"}: ${t.content.replace(/\s+/g, " ").slice(0, 400)}`);
  return { subject: subject.length >= 3 ? subject : "Help needed", body: `I asked the AI assistant and still need help.\n\n${lines.join("\n")}`.slice(0, 4000) };
}

/**
 * Six enforcement layers: (1) strict system prompt, (2) input classification, (3) KB retrieval,
 * (4) output validation, (5) out-of-scope refusal, (6) human escalation. The model is only called when layers 2 and 3 pass.
 */
export async function handleMessage(args: { message: string; history: Turn[]; callModel: CallModel }): Promise<PipelineResult> {
  const { text: userText, redacted } = redact(args.message);
  const history = args.history.map((t) => ({ role: t.role, content: t.content }));
  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant");
  const lastInScope = !!lastAssistant && !Object.values(REPLIES).includes(lastAssistant.content as never);
  const g = classifyInput({ message: args.message, lastAssistantInScope: lastInScope });
  switch (g.verdict) {
    case "empty": return canned("empty", "refused", false, userText, redacted, history);
    case "too_long": return canned("too_long", "refused", false, userText, redacted, history);
    case "greeting": return canned("greeting", "greeting", false, userText, redacted, history);
    case "human": return canned("human", "human", true, userText, redacted, history);
    case "injection": return canned("injection", "injection", false, userText, redacted, history);
    case "private_data": return canned("private_data", "private_data", true, userText, redacted, history);
    case "privileged": return canned("privileged", "privileged", true, userText, redacted, history);
    case "out_of_scope": return canned("out_of_scope", "refused", false, userText, redacted, history);
  }
  // follow-ups ("it still fails") borrow context from the last user turn so retrieval stays grounded
  const prevUser = [...history].reverse().find((t) => t.role === "user")?.content ?? "";
  const hits = retrieve(userText).length ? retrieve(userText) : g.reasons.includes("follow-up") ? retrieve(`${prevUser} ${userText}`) : [];
  if (!hits.length) return canned("no_kb", "no_kb", true, userText, redacted, history);
  const entries = hits.map((h) => h.entry);
  const kbText = entries.map((e) => e.text).join("\n");
  let raw: string;
  try { raw = await args.callModel(buildMessages(buildSystemPrompt(entries), history, userText)); }
  catch { return canned("unavailable", "unavailable", true, userText, redacted, history); }
  const v = validateOutput(raw, kbText);
  if (!v.ok) return canned("blocked_output", "blocked_output", true, userText, redacted, history);
  return { outcome: "answered", reply: v.reply, escalate: false, sources: entries.map((e) => e.id), redacted, userText };
}
