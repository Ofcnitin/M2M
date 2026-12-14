import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { deletePublicObject, inspectPublicObject } from "@/lib/r2";
import { PROFILE_IMAGE_TYPES, isOwnProfileKey, validateStoredImage } from "@/lib/profile-media";

const Body = z.object({ kind: z.enum(["avatar", "banner"]), key: z.string().max(200), type: z.enum(PROFILE_IMAGE_TYPES) });

/**
 * Step 2: after the browser PUT, the SERVER reads the stored object's size and first bytes, rejects anything that is not
 * a real JPEG/PNG/WebP within the size limit (deleting it), and only then attaches it to the caller's profile.
 * The DB guard (profiles_identity_guard) independently rejects keys that do not belong to the caller.
 */
export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || !isOwnProfileKey(p.data.kind, user.id, p.data.key)) return NextResponse.json({ error: "Invalid image." }, { status: 400 });
  const col = p.data.kind === "avatar" ? "avatar_url" : "banner_url";
  const { data: before } = await sb.from("profiles").select(col).eq("id", user.id).single();
  const found = await inspectPublicObject(p.data.key);
  if (!found) return NextResponse.json({ error: "Upload not found. Please try again." }, { status: 400 });
  const v = validateStoredImage(p.data.kind, p.data.type, found.size, found.head);
  if (!v.ok) { await deletePublicObject(p.data.key); return NextResponse.json({ error: v.error }, { status: 400 }); }
  const { error } = await sb.from("profiles").update({ [col]: p.data.key }).eq("id", user.id);
  if (error) { await deletePublicObject(p.data.key); return NextResponse.json({ error: "Could not save your image." }, { status: 400 }); }
  const old = (before as Record<string, unknown> | null)?.[col];
  if (isOwnProfileKey(p.data.kind, user.id, old) && old !== p.data.key) await deletePublicObject(old);
  return NextResponse.json({ ok: true, key: p.data.key });
}

/** Remove the caller's current avatar/banner. */
export async function DELETE(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const kind = new URL(req.url).searchParams.get("kind");
  if (kind !== "avatar" && kind !== "banner") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const col = kind === "avatar" ? "avatar_url" : "banner_url";
  const { data: before } = await sb.from("profiles").select(col).eq("id", user.id).single();
  const { error } = await sb.from("profiles").update({ [col]: null }).eq("id", user.id);
  if (error) return NextResponse.json({ error: "Could not remove the image." }, { status: 400 });
  const old = (before as Record<string, unknown> | null)?.[col];
  if (isOwnProfileKey(kind, user.id, old)) await deletePublicObject(old);
  return NextResponse.json({ ok: true });
}
