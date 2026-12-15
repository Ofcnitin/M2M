# Production Deployment Runbook

M2M deploys as two Cloudflare Workers, with Supabase for authentication/database and Backblaze B2 for media. This runbook describes the current branch architecture; it is not proof that production services have been provisioned.

## Release gates

- The current feature-branch GitHub Actions run must be green.
- A separate staging Supabase project, B2 buckets and Cloudflare Worker environment must exist. Test against staging before production.
- Confirm the actual Supabase project ref, region, backups and migration history in the dashboard. Repository records conflict on the earlier region; do not select a project based on an old note.
- B2 account access must be verified. The recorded B2 region is `eu-central-003`; confirm it in the dashboard before using it.
- Keep mature content disabled. Legal review and the SEC-007 release gate are separate from the initial public launch.

## 1. Supabase

1. Confirm the target project and whether it is staging or production.
2. Take/verify a restorable backup before a production schema change.
3. Run `supabase migration list` and reconcile the remote history with every migration in `supabase/migrations/` (currently through `0047_b2_cover_upload_jobs.sql`).
4. Apply migrations to staging first using the Supabase CLI procedure in `DATABASE_MIGRATION_GUIDE.md`. This migration is forward-only; never use `db reset` on a hosted project.
5. Run the database SQL suites and authenticated contract tests against staging.
6. Verify migration 0047 cover registration/claim flow, owner checks and private-key routing.
7. Confirm auth redirect URLs, email confirmation and admin MFA on the target project.

Production `supabase db push` is a separate release action. Review the exact pending migration list and obtain explicit release approval before applying it.

## 2. Backblaze B2 buckets

The expected layout is:
- **Public-read bucket:** ordinary/everyone and teen assets only.
- **Private bucket:** mature/restricted media and support attachments; no public hostname, CDN or public bucket policy.

The B2 screenshots previously recorded `m2m-media` and `m2m-media-private` as private. Therefore ordinary public CDN delivery is not ready until the public bucket is deliberately changed to public-read or a separate public-read bucket is created. Do not make that access-policy change implicitly. Verify names and permissions in the B2 dashboard before configuring the app.

Use the exact regional endpoint:
```text
B2_REGION=eu-central-003
B2_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
```

Create a **Multi-Bucket Application Key** restricted to the two M2M bucket IDs (not the account master key). Grant only these capabilities:
- `listFiles` — list objects and object versions.
- `readFiles` — HEAD/GET and source reads for copy.
- `writeFiles` — upload/copy and ordinary name-based deletes.
- `deleteFiles` — permanent deletion of individual object versions and delete markers.

The processor and mature-media migration depend on version listing and permanent version deletion. Keep the key ID and secret in server-side secrets only. Do not grant key-management or bucket-administration permissions.

Configure browser CORS on both buckets for the exact app origin and the signed `PUT` request headers. CORS is not a substitute for bucket privacy. The private bucket must not have a public domain.

## 3. Application Worker (`m2m-web`)

The app is built with vinext using `cloudflare.config.ts` and `vite.config.ts`; do not deploy it with a guessed Wrangler config.

1. Configure build-time public values: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_CDN_URL`, and any optional public image-transform setting.
2. Configure server-only runtime secrets/vars: `SUPABASE_SERVICE_KEY`, `ANALYTICS_SALT`, all B2 variables listed in `ENVIRONMENT_VARIABLES.md`, and `ADMIN_HOST` when the admin portal is enabled.
3. Set `B2_PUBLIC_BASE_URL` and `NEXT_PUBLIC_CDN_URL` to the **same HTTPS hostname**. The storage config and `npm run check:env` reject a mismatch.
4. Confirm the vinext response-cache bucket `m2m-web-response-store-cache-bodies` is created/bound by the current `cloudflare.config.ts` setup and is isolated from media buckets.
5. Build with staging public env values already loaded:
   ```bash
   npm ci
   npm run lint
   npm run typecheck
   npm test
   npm run build:vinext
   npx vinext-cloudflare deploy --dry-run
   ```
6. Build and deploy staging under an isolated Worker/cache name. In PowerShell:
   ```powershell
   $env:M2M_WORKER_NAME = "m2m-web-staging"
   $env:NEXT_PUBLIC_SUPABASE_URL = "<staging Supabase URL>"
   $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = "<staging publishable/anon key>"
   $env:NEXT_PUBLIC_CDN_URL = "https://<staging media hostname>"
   npm run build:vinext
   npm run deploy:vinext
   Remove-Item Env:M2M_WORKER_NAME
   ```
   In Bash, prefix both build/deploy commands with `M2M_WORKER_NAME=m2m-web-staging`. The default name remains `m2m-web` for production. The staging response-cache bucket defaults to `m2m-web-staging-response-store-cache-bodies`; create/bind that bucket separately. Set `M2M_CACHE_BUCKET` only when you deliberately choose a different isolated bucket.
   Never let staging point at production Supabase or B2 buckets.
7. Deploy the processor separately with `npx wrangler deploy --name m2m-processor-staging` after its staging-only variables/secrets have been configured on that Worker. Its cron triggers are enabled by the checked-in Wrangler config. Production names remain `m2m-web` and `m2m-processor`.
8. Verify the health endpoint returns `ready` and test public and private media routes.

## 4. Processor Worker (`m2m-processor`)

The processor uses the S3-compatible B2 API and scheduled reconciliation; it does not use R2 bindings or Cloudflare Queues.

1. Configure Worker vars/secrets: `B2_ENDPOINT`, `B2_REGION`, `B2_PUBLIC_BUCKET`, `B2_PRIVATE_BUCKET`, `SUPABASE_URL`; secrets `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `SUPABASE_SERVICE_KEY`.
2. Use the scoped B2 key, not an app/browser key.
3. Validate the project-local Wrangler config and dry-run:
   ```bash
   cd workers/processor
   npm ci
   npm run typecheck
   npm test
   npm run build
   npx wrangler deploy --dry-run
   ```
4. Deploy to the intended staging Worker and verify both cron triggers:
   - `*/5 * * * *`: scheduled publishing, pending chapter/cover processing, cleanup, account purge.
   - `0 3 * * *`: bounded orphan scan. Orphan candidates are recorded for review, never auto-deleted.
5. Test a real small chapter upload and cover upload in staging. Verify metadata, status transitions, bucket selection, invalid-object rejection and deletion across versions.

## 5. Existing mature-media migration

If the database contains mature assets whose keys are not under `restricted/`, run `scripts/migrate-mature-media.mjs` against a backup-backed staging copy first. The script now uses B2 credentials and permanently deletes every public source version only after copy verification and DB key update. Dry-run first; preserve its generated report; do not execute against production until separately approved.

## 6. Go-live smoke test

- `GET /api/health` returns `200` and `status: ready` (boolean checks only).
- Home, discover, series, reader, registration, email confirmation, sign-in/out, creator onboarding and admin MFA work.
- Ordinary media loads from the public hostname.
- The private bucket has no public route; restricted assets are accessible only through authenticated routes and short-lived signed URLs.
- Chapter and cover uploads pass through the processor; scheduled publishing and cleanup run.
- Account deletion removes all object versions for the account before Auth deletion.
- CSP/security headers, backups and restore procedure, logs and error monitoring are verified.

## 7. Rollback

Worker rollback restores code/version, not Supabase rows or B2 data. Database changes are forward-only; restore only under the approved backup/PITR procedure. Do not delete B2 buckets or alter object retention during a code rollback.
