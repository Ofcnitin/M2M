import { NextResponse } from "next/server";

// Deployment diagnostic. Reports only whether required configuration is PRESENT and
// whether the app can reach Supabase — never the values themselves. Safe to expose;
// it must not disclose bucket names, keys or any secret.
export const dynamic = "force-dynamic";

export async function GET() {
  const present = (name: string) => typeof process.env[name] === "string" && process.env[name]!.trim().length > 0;
  const required = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_CDN_URL",
    "SUPABASE_SERVICE_KEY",
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET",
    "R2_PRIVATE_BUCKET",
  ];
  const config = Object.fromEntries(required.map((name) => [name, present(name)]));
  const privateBucketDistinct =
    present("R2_PRIVATE_BUCKET") && process.env.R2_PRIVATE_BUCKET !== process.env.R2_BUCKET;

  let database: "ok" | "unreachable" | "not_configured" = "not_configured";
  if (present("NEXT_PUBLIC_SUPABASE_URL") && present("NEXT_PUBLIC_SUPABASE_ANON_KEY")) {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
        signal: AbortSignal.timeout(5000),
      });
      database = res.ok ? "ok" : "unreachable";
    } catch {
      database = "unreachable";
    }
  }

  // Mature content stays OFF when the switch cannot be verified; the app fails closed,
  // so this endpoint reports configuration only, not the switch value.
  const checks = {
    config,
    privateBucketDistinct,
    database,
    ready: Object.values(config).every(Boolean) && privateBucketDistinct && database === "ok",
  };
  return NextResponse.json({ status: checks.ready ? "ready" : "degraded", checks }, {
    status: checks.ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
