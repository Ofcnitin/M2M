import { NextResponse } from "next/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { privacyForRating, type MediaPrivacy } from "@/lib/media-keys";
import { decideUploadPrivacy, assertKeysMatchPrivacy } from "@/lib/upload-privacy";
import { isMatureContentEnabled, type SupabaseLike } from "@/lib/age";
import { signUploadForPrivacy, deleteObjectForPrivacy, deleteObject } from "@/lib/r2";

const MAX_BYTES = 15 * 1024 * 1024;
const Replace = z.object({ assetId: z.string().uuid(), type: z.enum(["image/jpeg", "image/png", "image/webp"]), size: z.number().int().positive().max(MAX_BYTES) });
const Remove = z.object({ assetId: z.string().uuid() });

type Sb = ReturnType<typeof supabaseServer>;

// Authoritative privacy for an asset: chapter_assets -> chapters -> series.content_rating.
// Returns null when the row/rating cannot be read (callers then fall back to the
// fail-safer prefix-based wrapper in r2.ts, never to a public default for restricted keys).
async function privacyForAsset(sb: Sb, assetId: string): Promise<MediaPrivacy | null> {
  const { data } = await sb.from("chapter_assets")
    .select("chapters(series(content_rating))").eq("id", assetId).maybeSingle();
  const rating = (data as unknown as { chapters: { series: { content_rating: string } | null } | null } | null)
    ?.chapters?.series?.content_rating;
  return typeof rating === "string" ? privacyForRating(rating) : null;
}

const deleteWithPrivacy = (key: string, privacy: MediaPrivacy | null) =>
  privacy ? deleteObjectForPrivacy(key, privacy) : deleteObject(key);

// Replace one image in place: same slot and order, new file. The RPC checks ownership and returns the old key.
export async function PATCH(req: Request) {
  const p = Replace.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Only JPEG, PNG or WebP files up to 15 MB are accepted." }, { status: 400 });
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_asset", rateLimitFromEnv("UPLOAD_ASSET", { limit: 60, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  // FAIL CLOSED: replacing requires a verified rating (and the switch for mature).
  const { data: cur, error: lookupError } = await sb.from("chapter_assets")
    .select("chapters(series(content_rating))").eq("id", p.data.assetId).maybeSingle();
  const rating = (cur as unknown as { chapters: { series: { content_rating: string } | null } | null } | null)?.chapters?.series?.content_rating;
  const decision = await decideUploadPrivacy({ lookupFailed: !!lookupError, found: !!cur, rating }, () => isMatureContentEnabled(sb as unknown as SupabaseLike));
  if (!decision.ok) return NextResponse.json({ error: decision.error }, { status: decision.status });
  const { privacy } = decision;
  const { data, error } = await sb.rpc("replace_chapter_asset", { p_asset: p.data.assetId, p_type: p.data.type, p_size: p.data.size });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return NextResponse.json({ error: error?.code === "42501" ? "Image not found." : "Could not replace the image." }, { status: error?.code === "42501" ? 404 : 500 });
  // Verify the NEW key before anything is deleted or signed.
  if (!assertKeysMatchPrivacy([row.new_key], privacy)) {
    console.error(JSON.stringify({ evt: "replace_key_privacy_mismatch", assetId: p.data.assetId }));
    return NextResponse.json({ error: "Replacement key does not match the series' privacy class. Replacement blocked." }, { status: 409 });
  }
  await deleteWithPrivacy(row.old_key, privacy);
  try {
    return NextResponse.json({ id: p.data.assetId, url: await signUploadForPrivacy(row.new_key, p.data.type, privacy) });
  } catch {
    return NextResponse.json({ error: "Media storage is not configured for this content rating." }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const p = Remove.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_asset", rateLimitFromEnv("UPLOAD_ASSET", { limit: 60, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  // Read the rating BEFORE the RPC deletes the row, so the delete targets the right bucket.
  const privacy = await privacyForAsset(sb, p.data.assetId);
  const { data: key, error } = await sb.rpc("remove_chapter_asset", { p_asset: p.data.assetId });
  if (error || !key) return NextResponse.json({ error: error?.code === "42501" ? "Image not found." : "Could not remove the image." }, { status: error?.code === "42501" ? 404 : 500 });
  await deleteWithPrivacy(key as string, privacy);
  return NextResponse.json({ ok: true });
}
