#!/usr/bin/env node
// Production configuration gate. Usage: `node scripts/check-env.mjs [--staging|--production]` with the target
// environment's variables loaded. Prints NAMES of problems only — never values. Exit 1 on any failure.
const env = process.env;
const problems = [];
const need = (k) => { if (!env[k] || !String(env[k]).trim()) problems.push(`missing ${k}`); };
const placeholder = /example\.|your-project|ci-dummy|changeme|\.invalid|localhost|127\.0\.0\.1/i;

["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_CDN_URL", "SUPABASE_SERVICE_KEY", "ANALYTICS_SALT",
 "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PRIVATE_BUCKET"].forEach(need);

for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_CDN_URL", "SUPABASE_SERVICE_KEY", "ANALYTICS_SALT"]) {
  if (env[k] && placeholder.test(env[k])) problems.push(`${k} looks like a placeholder/dev value`);
}
if (env.R2_BUCKET && env.R2_PRIVATE_BUCKET && env.R2_BUCKET.trim() === env.R2_PRIVATE_BUCKET.trim()) problems.push("R2_PRIVATE_BUCKET must differ from R2_BUCKET");
if (env.ANALYTICS_SALT && env.ANALYTICS_SALT.length < 16) problems.push("ANALYTICS_SALT must be at least 16 characters");
for (const k of Object.keys(env)) {
  if (/^NEXT_PUBLIC_.*(SERVICE|SECRET|R2_)/i.test(k)) problems.push(`${k}: secrets must never use the NEXT_PUBLIC_ prefix`);
}
if (env.NEXT_PUBLIC_CDN_URL && env.R2_PRIVATE_BUCKET && env.NEXT_PUBLIC_CDN_URL.includes(env.R2_PRIVATE_BUCKET)) problems.push("NEXT_PUBLIC_CDN_URL appears to point at the private bucket");
if (env.NEXT_PUBLIC_SUPABASE_URL && !/^https:\/\//.test(env.NEXT_PUBLIC_SUPABASE_URL)) problems.push("NEXT_PUBLIC_SUPABASE_URL must be https");

// Admin portal: must live on its own host; the portal is disabled (fail closed) when ADMIN_HOST is unset.
need("ADMIN_HOST");
if (env.ADMIN_HOST) {
  if (/^https?:|\/|:/.test(env.ADMIN_HOST)) problems.push("ADMIN_HOST must be a bare hostname (no scheme, port or path)");
  const site = (env.NEXT_PUBLIC_SITE_URL || "").replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  if (site && site === env.ADMIN_HOST.toLowerCase()) problems.push("ADMIN_HOST must differ from the public site host");
}
if (problems.length) { console.error("Configuration check FAILED:\n - " + problems.join("\n - ")); process.exit(1); }
console.log("Configuration check passed (names only checked; values not printed).");
