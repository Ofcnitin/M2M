# Database Migration Guide

## Current known state

- This branch contains migrations through `0046`. Confirm the exact files in `supabase/migrations/` and compare them with the hosted migration history before any hosted change.
- The hosted project previously recorded for M2M is ref `ahmlyplusekptxuiffxs`, region `eu-west-1` (Ireland). Verify the project ref and region in the Supabase dashboard before deployment. Older documentation that says Mumbai is stale.
- The hosted project was previously observed as empty, with no applied migrations and no public tables. Re-check before acting; do not assume this remains true.
- `supabase/config.toml` is committed for local development. Do not run `supabase init` in CI.

## Environments

| Environment | Purpose | Rule |
|---|---|---|
| Local | Disposable migration and SQL testing | May reset local database only |
| Staging | Hosted pre-production verification | Separate project, keys and data |
| Production | Actual service | Backup first; forward-only migration; explicit release approval |

## Local verification

```bash
npm ci
npm run test:db:embedded
```

This uses a disposable embedded PostgreSQL instance. It does not apply migrations to hosted Supabase.

With Docker and Supabase CLI, local-only testing may use `supabase start` and `supabase db reset`. Never run `db reset` against a linked hosted project.

## Staging verification

```bash
supabase link --project-ref <staging-project-ref>
supabase migration list
supabase db push
```

Run the SQL suites against staging using the database connection string and `ON_ERROR_STOP=1`. Verify:
- DOB required and under-13 registration rejected by database enforcement.
- Anonymous and signed-in users cannot read another user's DOB or age-policy state.
- Mature content remains invisible while the platform switch is off.
- RLS and RPC permissions match the security tests.
- Application health endpoint reports ready only when required configuration and Supabase reachability are valid.

## Production procedure (do not run until staging sign-off)

1. Confirm the project ref and region in the Supabase dashboard.
2. Confirm backups/PITR and record a restore point.
3. Run `supabase link --project-ref <production-ref>`.
4. Run `supabase migration list`; reconcile every local and remote migration before proceeding.
5. Review the exact pending migration list. Stop on any unexpected migration, drift or destructive change.
6. Only after explicit approval, run `supabase db push`.
7. Re-run read-only security checks and verify the mature-content switch remains false.

Never use `db reset`, drop schemas, manually edit migration history, or modify an already-applied migration. Add a new forward migration with matching SQL tests for future schema changes.

## Rules

- Hosted migration application is a release-owner action and requires explicit approval.
- Do not assume that a successful embedded database test proves hosted configuration is correct.
- Do not enable mature content as part of initial deployment.
- Keep staging and production projects, service keys, storage buckets and Worker secrets separate.
