import { NextResponse } from "next/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { z } from "zod";
import { randomUUID } from "crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { restrictedKeyFor } from "@/lib/media-keys";
import { decideUploadPrivacy, assertKeysMatchPrivacy } from "@/lib/upload-privacy";
import { isMatureContentEnabled, type SupabaseLike } from "@/lib/age";
import { signUploadForPrivacy } from "@/lib/r2";

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const Body = z.object({ seriesId: z.string().uuid(), type: z.enum(["image/jpeg", "image/png", "image/webp"]), size: z.number().int().positive().max(8 * 1024 * 1024) });

export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_cover", rateLimitFromEnv("UPLOAD_COVER", { limit: 20, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Covers must be JPEG, PNG or WebP up to 8 MB." }, { status: 400 });
  const { data: s, error } = await sb.from("series").select("id,content_rating").eq("id", p.data.seriesId).eq("creator_id", user.id).single();
  const decision = await decideUploadPrivacy({ lookupFailed: !!error && error.code !== "PGRST116", found: !!s, rating: s?.content_rating }, () => isMatureContentEnabled(sb as unknown as SupabaseLike));
  if (!decision.ok) return NextResponse.json({ error: decision.error }, { status: decision.status });
  const { privacy } = decision;
  const base = `${s!.id}/cover/${randomUUID()}.${EXT[p.data.type]}`;
  const key = privacy === "private" ? restrictedKeyFor(base) : base;
  try {
    const url = await signUploadForPrivacy(key, p.data.type, privacy);
    const { error: registrationError } = await sb.rpc("register_cover_upload", {
      p_series_id: s!.id, p_object_key: key, p_mime_type: p.data.type, p_expected_size: p.data.size,
    });
    if (registrationError) throw registrationError;
    return NextResponse.json({ key, url });
  } catch {
    return NextResponse.json({ error: "Media storage is not configured for this content rating." }, { status: 503 });
  }
}
