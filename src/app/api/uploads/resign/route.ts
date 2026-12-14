import { NextResponse } from "next/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { decideUploadPrivacy, assertKeysMatchPrivacy } from "@/lib/upload-privacy";
import { isMatureContentEnabled, type SupabaseLike } from "@/lib/age";
import { signUploadForPrivacy } from "@/lib/r2";

// A signed URL lives 10 minutes. A retry after expiry asks for a fresh one for the SAME asset and key,
// so retrying never creates a duplicate slot. The RPC checks ownership and that the asset still awaits its upload.
const Body = z.object({ assetId: z.string().uuid() });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_resign", rateLimitFromEnv("UPLOAD_RESIGN", { limit: 60, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  // Rating FIRST (fail closed), before the RPC changes any state.
  const { data: asset, error: lookupError } = await sb.from("chapter_assets")
    .select("chapters(series(content_rating))").eq("id", p.data.assetId).maybeSingle();
  const rating = (asset as unknown as { chapters: { series: { content_rating: string } | null } | null } | null)?.chapters?.series?.content_rating;
  const decision = await decideUploadPrivacy({ lookupFailed: !!lookupError, found: !!asset, rating }, () => isMatureContentEnabled(sb as unknown as SupabaseLike));
  if (!decision.ok) return NextResponse.json({ error: decision.error }, { status: decision.status });
  const { privacy } = decision;
  const { data, error } = await sb.rpc("resign_chapter_asset", { p_asset: p.data.assetId });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return NextResponse.json({ error: "This image can no longer be retried. Remove or replace it." }, { status: error?.code === "42501" ? 404 : 409 });
  // resign re-signs an EXISTING key: a key that disagrees with the rating's privacy is rejected, never signed.
  if (!assertKeysMatchPrivacy([row.storage_key], privacy)) {
    console.warn(JSON.stringify({ evt: "resign_key_privacy_mismatch", assetId: p.data.assetId, key: row.storage_key }));
    return NextResponse.json({ error: "This image's storage key does not match its series' content rating. Remove or replace it." }, { status: 409 });
  }
  try {
    return NextResponse.json({ url: await signUploadForPrivacy(row.storage_key, row.mime_type, privacy) });
  } catch {
    return NextResponse.json({ error: "Media storage is not configured for this content rating." }, { status: 503 });
  }
}
