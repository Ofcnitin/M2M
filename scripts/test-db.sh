#!/usr/bin/env bash
# Applies every migration to a throwaway local Supabase database and runs EVERY SQL
# test suite in supabase/tests, in filename order. Needs the Supabase CLI and Docker.
# Never point this at production: `supabase db reset` destroys the local database only.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f supabase/config.toml ]; then
  echo "supabase/config.toml is missing — it is committed; do not rely on 'supabase init'." >&2
  exit 1
fi

supabase start
supabase db reset

DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

shopt -s nullglob
files=(supabase/tests/*.sql)
if [ ${#files[@]} -eq 0 ]; then
  echo "No SQL test files found in supabase/tests" >&2
  exit 1
fi

for f in "${files[@]}"; do
  echo "== $f"
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f"
  echo "PASS $f"
done

echo "ALL SQL SUITES PASSED"
