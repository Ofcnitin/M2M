import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { signSupportUpload } from "@/lib/r2";
import { SUPPORT_FILE_MAX_BYTES, SUPPORT_FILE_TYPES, supportKey } from "@/lib/support";

const Body = z.object({ ticketId: z.string().uuid(), type: z.enum(SUPPORT_FILE_TYPES), size: z.number().int().positive().max(SUPPORT_FILE_MAX_BYTES) });

/** Step 1: signed PUT into the PRIVATE bucket. The caller must own the ticket (or be staff): RLS decides via the select below. */
export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to attach files." }, { status: 401 });
  const rl = await rateLimitShared(sb, "support_attach", rateLimitFromEnv("SUPPORT_ATTACH", { limit: 20, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many uploads. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Attach a JPEG, PNG, WebP, PDF or text file up to 10 MB." }, { status: 400 });
  const { data: t } = await sb.from("support_tickets").select("id,status,user_id").eq("id", p.data.ticketId).maybeSingle();
  if (!t) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  if (t.status === "closed" && t.user_id === user.id) return NextResponse.json({ error: "This ticket is closed." }, { status: 400 });
  const key = supportKey(p.data.ticketId, randomUUID(), p.data.type);
  try { return NextResponse.json({ key, url: await signSupportUpload(key, p.data.type, p.data.size) }); }
  catch { return NextResponse.json({ error: "Attachment storage is not configured." }, { status: 503 }); }
}
