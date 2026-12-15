import { NextResponse } from "next/server";
import { resolveBuckets } from "@/lib/storage-config";
export const dynamic = "force-dynamic";

export async function GET() {
  const present = (name: string) => typeof process.env[name] === "string" && process.env[name]!.trim().length > 0;
  const required = ["NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY","NEXT_PUBLIC_CDN_URL","SUPABASE_SERVICE_KEY","ANALYTICS_SALT",
    "B2_REGION","B2_ENDPOINT","B2_APPLICATION_KEY_ID","B2_APPLICATION_KEY","B2_PUBLIC_BUCKET","B2_PRIVATE_BUCKET","B2_PUBLIC_BASE_URL"];
  const config = Object.fromEntries(required.map((name) => [name, present(name)]));
  const publicBucket = process.env.B2_PUBLIC_BUCKET?.trim();
  const privateBucket = process.env.B2_PRIVATE_BUCKET?.trim();
  // Report only a boolean; never expose bucket names, URLs, or credentials.
  const privateBucketDistinct = Boolean(publicBucket && privateBucket && publicBucket !== privateBucket);
  let bucketConfigValid = false;
  try { resolveBuckets(process.env); bucketConfigValid = true; } catch { /* report booleans only */ }
  let database: "ok" | "unreachable" | "not_configured" = "not_configured";
  if (present("NEXT_PUBLIC_SUPABASE_URL") && present("NEXT_PUBLIC_SUPABASE_ANON_KEY")) {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, signal: AbortSignal.timeout(5000),
      });
      database = res.ok ? "ok" : "unreachable";
    } catch { database = "unreachable"; }
  }
  const ready = Object.values(config).every(Boolean) && privateBucketDistinct && bucketConfigValid && database === "ok";
  const checks = { config, privateBucketDistinct, bucketConfigValid, database, ready };
  return NextResponse.json({ status: ready ? "ready" : "degraded", checks }, {
    status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" },
  });
}
