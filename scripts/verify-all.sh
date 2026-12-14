#!/usr/bin/env bash
# Runs every check that could not be run in the authoring sandbox and writes verify-report.txt.
# Works as root or non-root. Needs: Node 22+, npm, network access. Optional: Docker + Supabase CLI (for the backend e2e step).
# Safe: touches only disposable local databases; never uses production credentials.
cd "$(dirname "$0")/.."
OUT=verify-report.txt; : > "$OUT"
run() { local name="$1"; shift; echo "=== $name" | tee -a "$OUT"
  if "$@" >>"$OUT.tmp" 2>&1; then echo "PASS  $name" | tee -a "$OUT"; else echo "FAIL  $name" | tee -a "$OUT"; { echo "--- output of: $name"; tail -60 "$OUT.tmp"; } >> "$OUT"; fi; rm -f "$OUT.tmp"; }
run "app: npm ci"                 npm ci
run "app: lint"                   npm run lint
run "app: typecheck"              npm run typecheck
run "app: unit tests"             npm test
run "app: next build"             env NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-dummy NEXT_PUBLIC_CDN_URL=https://media.example.com npm run build
run "worker: npm ci"              npm --prefix workers/processor ci
run "worker: typecheck"           npm --prefix workers/processor run typecheck
run "worker: tests"               npm --prefix workers/processor test
run "worker: wrangler dry-run"    bash -c "rm -rf .wrangler && npm --prefix workers/processor run build"
run "app: vinext (Cloudflare) build" env NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-dummy NEXT_PUBLIC_CDN_URL=https://media.example.com npm run build:vinext
run "db: all migrations + all SQL suites (embedded Postgres)" npm run test:db:embedded
run "env gate rejects empty env"  bash -c '! node scripts/check-env.mjs'
run "e2e: playwright browsers"    bash -c "npx playwright install --with-deps chromium || npx playwright install chromium"
run "e2e: public journeys"        env NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-dummy NEXT_PUBLIC_CDN_URL=https://media.example.com npm run test:e2e
if command -v supabase >/dev/null && docker info >/dev/null 2>&1; then
  supabase start -x studio,imgproxy,edge-runtime,logflare,vector >>"$OUT.tmp" 2>&1
  eval "$(supabase status -o env | sed 's/^/export /')"
  run "e2e: backend contract (local Supabase)" env E2E_SUPABASE_URL="$API_URL" E2E_SUPABASE_ANON_KEY="$ANON_KEY" npx playwright test e2e/staging.spec.ts --project=desktop
  supabase stop --no-backup >/dev/null 2>&1
else echo "SKIP  e2e: backend contract (needs Docker + Supabase CLI)" | tee -a "$OUT"; fi
echo; echo "Report written to $OUT — send it back." | tee -a "$OUT"
