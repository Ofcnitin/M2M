import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { deletePrivateObject, inspectPrivateObject } from "@/lib/r2";
import { SUPPORT_FILE_TYPES, isSupportKeyFor, safeFileName, supportErrorMessage, validateSupportFile } from "@/lib/support";

const Body = z.object({ ticketId: z.string().uuid(), messageId: z.string().uuid(), key: z.string().max(200), type: z.enum(SUPPORT_FILE_TYPES), name: z.string().max(300) });

/** Step 2: the server reads the stored object (size + first bytes), deletes it if invalid, then registers it through the RPC. */
export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || !isSupportKeyFor(p.data.ticketId, p.data.key)) return NextResponse.json({ error: "Invalid attachment." }, { status: 400 });
  const found = await inspectPrivateObject(p.data.key);
  if (!found) return NextResponse.json({ error: "Upload not found. Please try again." }, { status: 400 });
  const v = validateSupportFile(p.data.type, found.size, found.head);
  if (!v.ok) { await deletePrivateObject(p.data.key); return NextResponse.json({ error: v.error }, { status: 400 }); }
  const { data, error } = await sb.rpc("register_support_attachment", { p_ticket: p.data.ticketId, p_message: p.data.messageId, p_key: p.data.key, p_name: safeFileName(p.data.name), p_type: p.data.type, p_size: found.size });
  if (error) { await deletePrivateObject(p.data.key); return NextResponse.json({ error: supportErrorMessage(error) }, { status: 400 }); }
  return NextResponse.json({ ok: true, id: data });
}
