import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { signProfileImageUpload } from "@/lib/r2";
import { PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_TYPES, profileImageKey } from "@/lib/profile-media";

const Body = z.object({ kind: z.enum(["avatar", "banner"]), type: z.enum(PROFILE_IMAGE_TYPES), size: z.number().int().positive() });

/** Step 1: signed single-object PUT for the caller's own avatar/banner. The key is built here from the session user id. */
export async function POST(req: Request) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  const rl = await rateLimitShared(sb, "upload_profile_image", rateLimitFromEnv("UPLOAD_PROFILE_IMAGE", { limit: 10, windowMs: 60_000 }));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Images must be JPEG, PNG or WebP." }, { status: 400 });
  const max = PROFILE_IMAGE_MAX_BYTES[p.data.kind];
  if (p.data.size > max) return NextResponse.json({ error: `${p.data.kind === "avatar" ? "Avatars" : "Banners"} can be at most ${max / 1024 / 1024} MB.` }, { status: 400 });
  const { data: me } = await sb.from("profiles").select("suspended").eq("id", user.id).single();
  if (!me || me.suspended) return NextResponse.json({ error: "Your account cannot upload right now." }, { status: 403 });
  const key = profileImageKey(p.data.kind, user.id, randomUUID(), p.data.type);
  try {
    return NextResponse.json({ key, url: await signProfileImageUpload(key, p.data.type, p.data.size) });
  } catch {
    return NextResponse.json({ error: "Image storage is not configured." }, { status: 503 });
  }
}
