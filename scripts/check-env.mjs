#!/usr/bin/env node
// Production configuration gate. Prints variable names only, never values.
const env = process.env, problems = [];
const need = (k) => { if (!env[k] || !String(env[k]).trim()) problems.push(`missing ${k}`); };
const placeholder = /example\.|your-project|ci-dummy|changeme|\.invalid|localhost|127\.0\.0\.1/i;
["NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY","NEXT_PUBLIC_CDN_URL","SUPABASE_SERVICE_KEY","ANALYTICS_SALT",
 "B2_REGION","B2_ENDPOINT","B2_APPLICATION_KEY_ID","B2_APPLICATION_KEY","B2_PUBLIC_BUCKET","B2_PRIVATE_BUCKET","B2_PUBLIC_BASE_URL"].forEach(need);
for (const k of ["NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY","NEXT_PUBLIC_CDN_URL","SUPABASE_SERVICE_KEY","ANALYTICS_SALT","B2_ENDPOINT","B2_PUBLIC_BASE_URL"]) {
  if (env[k] && placeholder.test(env[k])) problems.push(`${k} looks like a placeholder/dev value`);
}
if (env.B2_PUBLIC_BUCKET && env.B2_PRIVATE_BUCKET && env.B2_PUBLIC_BUCKET.trim() === env.B2_PRIVATE_BUCKET.trim()) problems.push("B2_PUBLIC_BUCKET and B2_PRIVATE_BUCKET must differ");
if (env.B2_REGION && env.B2_ENDPOINT && env.B2_ENDPOINT.replace(/\/$/,"") !== `https://s3.${env.B2_REGION}.backblazeb2.com`) problems.push("B2_ENDPOINT does not match B2_REGION");
if (env.B2_PUBLIC_BASE_URL && env.NEXT_PUBLIC_CDN_URL) {
  try {
    const publicOrigin = new URL(env.B2_PUBLIC_BASE_URL).origin;
    const browserOrigin = new URL(env.NEXT_PUBLIC_CDN_URL).origin;
    if (publicOrigin !== browserOrigin) problems.push("B2_PUBLIC_BASE_URL and NEXT_PUBLIC_CDN_URL must use the same public delivery hostname");
  } catch { problems.push("B2_PUBLIC_BASE_URL and NEXT_PUBLIC_CDN_URL must be valid URLs"); }
}
if (env.ANALYTICS_SALT && env.ANALYTICS_SALT.length < 16) problems.push("ANALYTICS_SALT must be at least 16 characters");
for (const k of Object.keys(env)) if (/^NEXT_PUBLIC_.*(SERVICE|SECRET|B2_)/i.test(k)) problems.push(`${k}: secrets must never use NEXT_PUBLIC_ prefix`);
if (env.NEXT_PUBLIC_SUPABASE_URL && !/^https:\/\//.test(env.NEXT_PUBLIC_SUPABASE_URL)) problems.push("NEXT_PUBLIC_SUPABASE_URL must be https");
need("ADMIN_HOST");
if (env.ADMIN_HOST) {
  if (/^https?:|\/|:/.test(env.ADMIN_HOST)) problems.push("ADMIN_HOST must be a bare hostname (no scheme, port or path)");
  const site = (env.NEXT_PUBLIC_SITE_URL || "").replace(/^https?:\/\//,"").split("/")[0].toLowerCase();
  if (site && site === env.ADMIN_HOST.toLowerCase()) problems.push("ADMIN_HOST must differ from the public site host");
}
if (problems.length) { console.error("Configuration check FAILED:\n - " + problems.join("\n - ")); process.exit(1); }
console.log("Configuration check passed (names only checked; values not printed).");
