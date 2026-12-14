# Backblaze B2 storage migration

## Current status

The B2 implementation is complete in code on `feature/backblaze-b2-storage`; `main` and live infrastructure have not been changed. The app storage adapter, B2 processor, scheduled polling, durable cover upload jobs, version-aware deletion, mature-media migration utility, environment checks and release documentation are present. CI and staging validation remain release gates. No production buckets, access policies, hosted database, Cloudflare Workers or secrets have been changed.

## Target architecture

- **Application:** Next.js 15 / React 19 built for Cloudflare Workers using vinext.
- **Database/auth:** Supabase Postgres and Auth. Confirm actual project ref/region in dashboard; historical repository notes conflict.
- **Media:** Backblaze B2 S3-compatible API with an ordinary-media public-read bucket and a physically private restricted-media bucket.
- **Processor:** separate Cloudflare Worker using B2 SigV4 and scheduled polling; Event Notifications and Cloudflare Queues are not required.
- **Mature content:** OFF. Restricted assets stay private and are served only through authenticated routes with short-lived signed GET URLs.

## B2 account observations

Previously supplied dashboard screenshots showed:
- Endpoint `https://s3.eu-central-003.backblazeb2.com`.
- Buckets `m2m-media` and `m2m-media-private`.
- Both buckets were private, empty and configured to keep versions.

Confirm these details again before deployment. Ordinary public CDN delivery will not work while the public bucket remains private. Do not silently change its access policy; either deliberately configure the intended public bucket as public-read or create a separate public-read bucket. Keep the restricted bucket private and without a public hostname.

## Implemented application storage

The legacy module path `src/lib/r2.ts` is retained to avoid changing every caller, but it now constructs an AWS SDK S3-compatible client against the configured B2 endpoint. It uses B2 application keys, separate public/private bucket names, presigned PUT/GET operations and privacy checks. `src/lib/storage-config.ts` rejects missing values, incorrect region endpoints, non-HTTPS delivery URLs, shared buckets and mismatched `B2_PUBLIC_BASE_URL` / `NEXT_PUBLIC_CDN_URL` hostnames.

There is no intended silent R2 fallback on this branch.

## Implemented processor

`workers/processor/src/s3.ts` implements the dependency-free B2 SigV4 operations used by the processor: HEAD, range GET, object listing, version listing, object deletion and explicit version deletion.

`workers/processor/src/index.ts` uses scheduled polling:
- Chapter assets are discovered from authoritative pending/processing database rows. The series rating determines bucket choice; unknown/invalid ratings fail closed.
- Cover uploads are registered through `register_cover_upload` before the signed PUT URL is returned. Migration `0047_b2_cover_upload_jobs.sql` adds durable jobs and the `claim_cover_upload_jobs` leasing RPC.
- Cleanup enumerates object versions and delete markers; key-only deletion is not considered permanent erasure.
- Account purge deletes all versions in the account's avatar/banner and private support prefixes before Auth deletion.
- Orphan scans record candidates for review; they do not automatically delete them.
- Crons: every five minutes for scheduled jobs, assets, cover jobs, cleanup and purge; daily at 03:00 UTC for the bounded orphan scan.

These behaviors have code-level CI/unit coverage; actual B2 API behavior, cron operation and hosted Supabase authorization still need staging validation.

## Mature-media migration

`scripts/migrate-mature-media.mjs` now uses B2 credentials and endpoint configuration. It copies public-keyed mature media to the private bucket, verifies the destination, updates the database reference, then permanently deletes every public source version and delete marker. It has dry-run and rollback planning modes; it must be rehearsed against a backup-backed staging copy before production use.

## Configuration contract

App and processor require:
- `B2_REGION`
- `B2_ENDPOINT`
- `B2_APPLICATION_KEY_ID`
- `B2_APPLICATION_KEY`
- `B2_PUBLIC_BUCKET`
- `B2_PRIVATE_BUCKET`

App additionally requires `B2_PUBLIC_BASE_URL`; the browser bundle requires `NEXT_PUBLIC_CDN_URL` to be the same HTTPS hostname. The processor also requires `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. All credentials stay server-side.

## Release sequence

1. Complete the current GitHub Actions run and fix any failures on this feature branch.
2. Compare hosted Supabase migration history with the repository through migration 0047; apply it to staging only after review.
3. Configure staging B2 buckets, privacy policy, CORS and a least-privilege application key.
4. Configure separate staging app and processor Workers with staging-only Supabase/B2 resources.
5. Test signed uploads, chapter and cover processing, invalid-media rejection, public/private boundaries, version erasure, account purge, cron triggers and browser flows.
6. Complete legal, backups/restore, monitoring, domain, admin MFA and release checklist reviews.
7. Only after staging sign-off, prepare production migration/deployment steps. Production changes require explicit release approval.

## Non-goals

- No production bucket creation or ACL changes.
- No hosted Supabase migration without explicit approval.
- No production Worker deployment or secret mutation without explicit approval.
- No mature-content enablement.
