import { NextResponse } from "next/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { decideUploadPrivacy, assertKeysMatchPrivacy } from "@/lib/upload-privacy";
import { isMatureContentEnabled, type SupabaseLike } from "@/lib/age";
import { signUploadForPrivacy } from "@/lib/r2";

const MAX_BYTES = 15 * 1024 * 1024;
const Body = z.object({
  chapterId: z.string().uuid(),
  files: z.array(z.object({ type: z.enum(["image/jpeg", "image/png", "image/webp"]), size: z.number().int().positive().max(MAX_BYTES) })).min(1).max(200),
});

export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_sign", rateLimitFromEnv("UPLOAD_SIGN", { limit: 20, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Only JPEG, PNG or WebP files up to 15 MB are accepted." }, { status: 400 });
  const { chapterId, files } = parsed.data;

  // Privacy comes from the series' DB content_rating (authoritative), never the key
  // prefix. FAIL CLOSED: an error, a missing chapter or an unrecognised rating must not
  // be treated as "public".
  const { data: chapter, error: chapterError } = await sb.from("chapters")
    .select("series_id,series(content_rating)").eq("id", chapterId).maybeSingle();
  const rating = (chapter as unknown as { series: { content_rating: string } | null } | null)?.series?.content_rating;
  const decision = await decideUploadPrivacy({ lookupFailed: !!chapterError, found: !!chapter, rating }, () => isMatureContentEnabled(sb as unknown as SupabaseLike));
  if (!decision.ok) return NextResponse.json({ error: decision.error }, { status: decision.status });
  const { privacy } = decision;

  // Slots and storage keys are created by the register_chapter_assets RPC, which checks
  // ownership, creator status and limits, and moves a draft chapter to "uploading".
  const { data: assets, error } = await sb.rpc("register_chapter_assets", { p_chapter: chapterId, p_files: files });
  if (error || !assets) return NextResponse.json({ error: error?.code === "42501" ? "Chapter not found." : "Could not prepare the upload." }, { status: error?.code === "42501" ? 404 : 500 });
  const rows = assets as { id: string; storage_key: string; display_order: number; mime_type: string }[];

  // Every DB-minted key must carry the class the rating demands (public<->restricted/), otherwise nothing is signed.
  if (!assertKeysMatchPrivacy(rows.map((a) => a.storage_key), privacy)) {
    console.error(JSON.stringify({ evt: "upload_key_privacy_mismatch", chapterId, privacy }));
    return NextResponse.json({ error: "Storage keys do not match this series' privacy class. Upload blocked." }, { status: 409 });
  }

  try {
    const uploads = await Promise.all(rows.map(async (a) => ({
      id: a.id,
      order: a.display_order,
      url: await signUploadForPrivacy(a.storage_key, a.mime_type, privacy),
    })));
    return NextResponse.json({ uploads });
  } catch {
    // Missing private-bucket configuration or a signing failure: never fall back.
    return NextResponse.json({ error: "Media storage is not configured for this content rating." }, { status: 503 });
  }
}
