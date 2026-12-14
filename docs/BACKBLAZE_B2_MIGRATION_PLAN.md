# Backblaze B2 storage migration plan

Status: B2 application adapter, B2 polling processor, cover job registration, B2 mature-media migration utility and release runbooks are implemented on the isolated feature branch. CI and real staging validation remain release gates. No production configuration, hosted database, bucket access policy, or secrets have been changed.

## Target release architecture

- App: Next.js 15 / React 19 built for Cloudflare Workers using vinext.
- Database and authentication: hosted Supabase project in eu-west-1 (Ireland), project ref previously recorded as `ahmlyplusekptxuiffxs`. Verify the dashboard before deployment.
- Object storage: Backblaze B2 S3-compatible API, with separate public-read and private buckets.
- Processor: separate Cloudflare Worker using the B2 S3-compatible API and scheduled polling/reconciliation. Event Notifications are optional and are not a release dependency.
- Mature content: disabled. Restricted assets remain in the private bucket and are served only through authenticated application routes with short-lived signed GET URLs.

## Account facts observed

The Backblaze dashboard screenshots show:
- Region endpoint: `s3.eu-central-003.backblazeb2.com`.
- `m2m-media`: private, currently empty.
- `m2m-media-private`: private, currently empty.
- Both buckets show "Keep all versions" and encryption enabled.

The current two-bucket setup is not yet ready for ordinary public CDN delivery because both buckets are private. Do not change either bucket's access level during implementation. The final deployment setup must designate/create a public-read bucket for ordinary content and retain a private bucket for restricted content. Confirm exact bucket names and access policy before entering production configuration.

## Why a storage adapter is required

The app's `src/lib/r2.ts` is already built on AWS SDK S3 commands and presigned PUT/GET, but it hardcodes the R2 endpoint and R2 environment names. This can be generalized to a provider-neutral S3-compatible client configured for B2. All callers currently import from the historical `r2.ts` module; keep a compatibility export during migration or update every import in one tested change.

The processor now uses a dependency-free B2 S3 SigV4 client in `workers/processor/src/s3.ts` for reads, listing, version enumeration and deletion. `workers/processor/src/index.ts` uses scheduled polling for pending chapter assets and durable cover jobs; it no longer declares R2 bindings or consumes queue events. Validate this integration in CI and against staging B2 before deployment.

## Polling-first processing design

Do not wait for Backblaze Event Notifications. The processor must use scheduled reconciliation to find unprocessed assets and pending cover uploads, then invoke the same idempotent validation path used for event-triggered work.

Requirements before enabling creator uploads:
1. Query only authoritative pending database records; never infer privacy from a client-supplied value.
2. Resolve each object's bucket from the owning series' database content rating; fail closed when the rating is unavailable.
3. Process both ordinary and restricted assets without crossing bucket boundaries.
4. Make repeated scans safe: ready/failed records are no-ops, concurrent runs cannot publish invalid assets, and transient errors remain eligible for retry.
5. Cover uploads must be discoverable after a browser upload completes. The current cover-signing route returns a key but does not persist a pending-cover job; implementation must add a durable database-backed registration mechanism or another demonstrably reliable reconciliation strategy. Do not claim cover processing works until tested.
6. Cleanup and orphan scanning must work against B2 pagination and versioning.
7. Account deletion must permanently remove all versions where erasure is required, not merely create a delete marker.

Cover registration is implemented through migration `0047_b2_cover_upload_jobs.sql` and the `register_cover_upload` / `claim_cover_upload_jobs` RPCs. Apply it to a disposable local or staging database and test the authenticated ownership/privacy checks before deployment. No production schema changes are pre-approved by this plan.

## B2 S3 compatibility and safety

- Use SigV4 and the regional endpoint shown by the account; confirm the region from the B2 dashboard/API before configuration.
- Presigned PUT and GET are supported; browser CORS must allow the application origin and PUT headers.
- B2 bucket access is bucket-level (private or public-read); do not rely on per-object ACLs.
- Public assets may use a public delivery hostname only after the public bucket is intentionally configured and tested.
- Restricted assets must never use the public hostname. Use authenticated routes and short-lived signed GET URLs.
- Keep B2 credentials server-side only. Never use `NEXT_PUBLIC_` for application keys.

## Versioning and deletion

The observed buckets retain all versions. A key-only DeleteObject is not proof of permanent erasure. Implement and test version-aware listing and deletion for account purge and privacy erasure. Do not add lifecycle rules or change retention until the retention/recovery policy is agreed.

## Configuration contract (target; do not configure until code lands)

- `B2_REGION`
- `B2_ENDPOINT`
- `B2_APPLICATION_KEY_ID`
- `B2_APPLICATION_KEY`
- `B2_PUBLIC_BUCKET`
- `B2_PRIVATE_BUCKET`
- `B2_PUBLIC_BASE_URL`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY`

The target app/processor must have no silent R2 fallback. Remove obsolete R2 variables only after all application and processor code has migrated and tests pass.

## Release sequence

1. Implement provider-neutral B2 S3 adapter in the app and processor.
2. Implement durable polling/reconciliation for chapter assets and covers.
3. Implement version-aware deletion, cleanup, and orphan scan.
4. Add unit, integration, privacy, retry, duplicate-scan, concurrency, and deletion tests.
5. Update health checks, environment validation, Wrangler configuration, mature-media migration tooling, and B2 deployment documentation.
6. Run full repository verification and create a draft PR; keep `main` unchanged until review and approval.
7. Provision staging buckets/Worker/Supabase settings, deploy staging, and verify end-to-end.
8. Only after staging sign-off, prepare a single ordered production deployment checklist. Production migration/deployment requires explicit approval.

## Explicit non-goals

- No production R2 changes or data migration.
- No hosted Supabase DDL or migration application without explicit approval.
- No bucket ACL changes, bucket creation, lifecycle changes, or secret creation by this code task.
- No mature-content enablement.
