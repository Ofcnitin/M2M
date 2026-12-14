import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { handleMessage, type PipelineResult, type Turn } from "@/lib/support-ai/pipeline";
import { makeGroqCaller } from "@/lib/support-ai/groq";
import { REPLIES } from "@/lib/support-ai/guard";

export const dynamic = "force-dynamic";
const Body = z.object({ conversationId: z.string().uuid().nullish(), message: z.string().max(5000) });
const enc = new TextEncoder();
const sse = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

/** Streams a (validated) reply as SSE: meta -> delta* -> done. The model call is server-side only; GROQ_API_KEY never leaves this file. */
function stream(meta: Record<string, unknown>, reply: string) {
  const parts = reply.match(/\S+\s*/g) ?? [reply];
  return new Response(new ReadableStream({
    start(c) { c.enqueue(sse("meta", meta)); for (let i = 0; i < parts.length; i += 3) c.enqueue(sse("delta", { text: parts.slice(i, i + 3).join("") })); c.enqueue(sse("done", {})); c.close(); },
  }), { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}

export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the AI assistant." }, { status: 401 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  if (process.env.SUPPORT_AI_ENABLED === "false") return stream({ outcome: "unavailable", escalate: true }, REPLIES.unavailable);
  const rl = await rateLimitShared(sb, "support_ai", rateLimitFromEnv("SUPPORT_AI", { limit: 8, windowMs: 60_000 }));
  if (!rl.ok) return stream({ outcome: "rate_limited", escalate: false }, REPLIES.rate_limited);
  const limit = Math.max(1, Number(process.env.SUPPORT_AI_DAILY_LIMIT) || 60);
  const { data: used } = await sb.rpc("ai_support_usage");
  if (Number(used) >= limit) return stream({ outcome: "quota", escalate: true }, REPLIES.quota);

  // History comes from the database (RLS: own conversations only), never from the client, so assistant turns cannot be forged.
  let history: Turn[] = [];
  if (p.data.conversationId) {
    const { data: rows } = await sb.from("support_ai_messages").select("role,content").eq("conversation_id", p.data.conversationId).order("id", { ascending: false }).limit(6);
    history = ((rows ?? []) as Turn[]).reverse();
  }
  const r: PipelineResult = await handleMessage({ message: p.data.message, history, callModel: makeGroqCaller({ GROQ_API_KEY: process.env.GROQ_API_KEY, GROQ_MODEL: process.env.GROQ_MODEL }) });

  let conversationId: string | null = p.data.conversationId ?? null;
  if (p.data.message.trim()) {
    const { data: cid } = await sb.rpc("ai_support_record", { p_conversation: conversationId, p_user: r.userText, p_assistant: r.reply, p_outcome: r.outcome });
    if (typeof cid === "string") conversationId = cid;
  }
  return stream({ conversationId, outcome: r.outcome, escalate: r.escalate, draft: r.draft ?? null, redacted: r.redacted, sources: r.sources }, r.reply);
}
