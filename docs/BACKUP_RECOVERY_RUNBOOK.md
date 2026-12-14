# Backup & Recovery Runbook

## What must be recoverable

| Asset | Mechanism | Owner action |
|-------|-----------|--------------|
| PostgreSQL (users, series, chapters, RLS data, audit log) | Supabase automated daily backups (+ PITR if enabled) | Confirm the plan and retention; note a restore point before each migration. |
| Auth users | Included in the Supabase database backup | Same restore as the database. |
| Public/media objects (R2) | R2 durability; optional object versioning / lifecycle | Enable versioning if the plan supports it; otherwise keep the mature-media migration reports. |
| Secrets | Releases owner's secret manager / Cloudflare | Never in the repo. Rotate on suspected exposure. |
| Source | Git repository + release tag | Tag each production release. |

## Before every production migration

1. Open the Supabase dashboard → Database → Backups; confirm the latest backup succeeded.
2. Note the restore timestamp in the change record.
3. Export the migration list (`supabase migration list`) into the change record.
4. Then apply with `supabase db push` (see `DATABASE_MIGRATION_GUIDE.md`).

## Restore procedure (database)

1. Stop writes if possible (pause the Worker / put up maintenance) to avoid split data.
2. Supabase dashboard → Database → Backups → restore the chosen backup (or PITR to a
   timestamp).
3. Wait for the restore to complete; confirm the project is healthy.
4. Run the read-only checks:
   ```sql
   select count(*) from profiles;
   select mature_content_enabled from platform_settings;      -- must be false unless intentionally on
   select count(*) from supabase_migrations.schema_migrations;
   ```
5. Re-deploy the application/Worker versions that match the restored schema.
6. Run the smoke test in `PRODUCTION_DEPLOYMENT.md`.

## Restore procedure (objects)

- A deleted object can only be recovered if R2 versioning/lifecycle was enabled. Check
  the bucket's versioning setting before relying on this.
- `cleanup_jobs` gives a 10-minute grace period before deletion and re-checks that a key
  is unreferenced, so in-flight uploads are not deleted.
- `orphan_candidates` are **dry-run only** until an admin approves them (minimum age 7
  days).

## Incident notes

- If a migration fails midway, do not hand-edit; restore and re-apply a corrected
  forward-only migration.
- If restricted media is ever suspected to have been publicly reachable: disable mature
  content immediately (`select set_mature_content_enabled(false, 'incident <id>')`),
  invalidate CDN caches for the affected keys, rotate R2 credentials, and follow the
  legal/notification process.
