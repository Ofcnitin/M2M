import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { signSupportDownload } from "@/lib/r2";
import { isImageType } from "@/lib/support";

/** Authorised download: RLS on support_attachments only returns rows for the ticket owner or staff; the redirect lives 60 seconds. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const { data: a } = await sb.from("support_attachments").select("storage_key,file_name,mime_type").eq("id", id).maybeSingle();
  if (!a) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const url = await signSupportDownload(a.storage_key, a.file_name, a.mime_type, isImageType(a.mime_type));
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Storage unavailable." }, { status: 503 }); }
}
