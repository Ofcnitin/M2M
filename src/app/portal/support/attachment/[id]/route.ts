import { NextResponse } from "next/server";
import { portalAudit, requirePortal } from "@/lib/portal/auth";
import { signSupportDownload } from "@/lib/r2";
import { isImageType } from "@/lib/support";

/** Staff attachment download on the admin host. Needs a full portal session (login + MFA); RLS (support.read) filters the row; the link lives 60 s; every view is audited. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { sb } = await requirePortal("support.read");
  const { data: a } = await sb.from("support_attachments").select("ticket_id,storage_key,file_name,mime_type").eq("id", id).maybeSingle();
  if (!a) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await portalAudit(sb, "support_attachment_view", "ticket", a.ticket_id, { attachment: id });
  try {
    const url = await signSupportDownload(a.storage_key, a.file_name, a.mime_type, isImageType(a.mime_type));
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Storage unavailable." }, { status: 503 }); }
}
