# Database Migration Guide

## Current state

- Migrations: `0001` … `0044`, applied in numeric order (0032–0041: universal profiles, support tickets, admin portal, settings, RPC exposure hardening, appearance preferences, profile owner-read + visibility, support-attachment visibility; see the matching docs). `0025` (privacy + mature kill
  switch + mandatory DOB) and `0026` (shared rate limiting) are the v9 release additions. `0027` (caller-scoped rate limit), `0028` (registration hardening), `0029` (write-abuse limits) `0030` (report duplicate rule) and `0031` (legal consent: policy versions + acceptance records) follow and must not be skipped.
- Config: `supabase/config.toml` is committed. Do **not** run `supabase init` in CI.
- Verified from an empty database: all 26 migrations apply, then 8 SQL suites pass
  (PostgreSQL 19).

## Three separate environments

| Environment | How | Notes |
|-------------|-----|-------|
| Local | `npm run test:db:embedded` or `npm run test:db` | Disposable. Embedded harness needs no Docker. `test:db` uses the Supabase CLI (`supabase start` + `db reset`) — local only. |
| Staging | linked Supabase staging project, `supabase db push` | Run the suites against it (below) before production. |
| Production | linked production project, `supabase db push` | Never `db reset`, never `drop database`. Take a backup first. |

## Local

```bash
npm ci
npm run test:db:embedded        # rootless embedded PostgreSQL: all migrations + suites
# or, with Docker:
supabase start && supabase db reset
for f in supabase/tests/*.sql; do psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

Clear the embedded database any time by deleting the temporary data directory it prints
(or simply re-running: it creates a fresh disposable database each time).

## Staging verification

```bash
supabase link --project-ref <staging-ref>
supabase db push                     # applies only unapplied migrations
DB_URL="postgresql://postgres:<pw>@db.<staging-ref>.supabase.co:5432/postgres" \
  bash -c 'for f in supabase/tests/*.sql; do psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f"; done'
```

The suites wrap themselves in `begin; … rollback;` so they leave no data behind, but run
them against staging, not production, as a rule.

Then verify the app on staging: sign-up with an under-13 DOB must fail, sign-up without
a DOB must fail, anon `select date_of_birth from profiles` must fail, mature series must
be invisible while the switch is off, and `/api/health` must report ready.

## Production

1. **Backup / PITR checkpoint.** Confirm the Supabase project has daily backups (and PITR
   if available) and note the restore point. See `BACKUP_RECOVERY_RUNBOOK.md`.
2. Apply:
   ```bash
   supabase link --project-ref <prod-ref>
   supabase migration list          # confirm what is applied vs local
   supabase db push                 # forward-only
   ```
3. Post-migration checks (read-only):
   ```sql
   select count(*) from supabase_migrations.schema_migrations;
   select mature_content_enabled from platform_settings;      -- expect false
   select has_column_privilege('anon','profiles','date_of_birth','select'); -- expect false
   select proname from pg_proc where proname in ('my_age_status','rate_limit_hit','mature_content_enabled');
   ```
4. If anything is wrong, restore from the backup — do not hand-edit production schema.

## Rules

- Forward-only. Never edit an applied migration; add `0027_…`.
- Additive where possible; no destructive changes without a backup and a documented
  rollback.
- No migration may weaken RLS, re-grant PII columns, or remove the mature switch.
- Every schema change ships with a suite in `supabase/tests/`.
