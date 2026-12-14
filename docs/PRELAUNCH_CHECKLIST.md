# Pre-Launch Checklist

This checklist is the release gate. A checked box must be supported by an actual test, dashboard state or reviewed document—not an assumption.

## Code and CI

- [x] B2 S3-compatible storage adapter replaces R2-specific app storage operations on the feature branch (historical `src/lib/r2.ts` module name is retained for compatibility).
- [x] Processor uses B2-compatible storage operations; no native R2 binding remains.
- [x] Scheduled polling/reconciliation discovers pending chapter assets and registered cover uploads.
- [ ] Polling is idempotent, bounded, concurrency-safe and retryable in a real B2/Supabase staging environment.
- [x] B2 version-aware deletion is implemented with mock/unit coverage for processor cleanup, account purge and mature-media migration.
- [x] App lint, typecheck, unit tests, Next.js production build and Cloudflare/vinext build pass on the B2 feature branch.
- [x] Processor typecheck, unit tests, build and Wrangler validation pass on the B2 feature branch.
- [x] Database migration/SQL suite, disposable local Supabase backend contract suite, and public browser E2E suite pass in GitHub Actions on the code-equivalent release commit.
- [ ] Staging browser and backend E2E tests pass.
- [ ] Secret scan confirms no credentials in source, build output, logs or artifacts.

## Hosted services

- [ ] Supabase project ref and region verified in dashboard. Previously recorded project: `ahmlyplusekptxuiffxs`, `eu-west-1` (Ireland).
- [ ] Hosted migration history compared with repository migrations through `0047`; pending migrations reviewed before approval.
- [ ] Auth Site URL, callback URLs, email confirmation and SMTP tested.
- [ ] Backups/PITR configured and restore procedure rehearsed.
- [ ] Separate staging and production Supabase projects/keys are used.
- [ ] B2 account region and S3 endpoint confirmed.
- [ ] Dedicated B2 application keys scoped to the required buckets and operations; master key is not used by the app.
- [ ] One public-read bucket is configured for ordinary media; private bucket remains private for restricted media.
- [ ] Public delivery hostname/TLS and browser CORS tested.
- [ ] Private bucket has no public URL, CDN route or public-read access.
- [ ] Cloudflare app and processor Workers have separate staging and production configuration.
- [ ] Processor cron schedules, retry behaviour and operational alerts verified.

## Legal and operator release blockers

- [ ] Qualified Indian legal counsel reviews Terms, Privacy Policy, copyright policy, content classification, age model and grievance process.
- [ ] Operator identity/contact and grievance process are legally reviewed and accurate.
- [ ] DPDP Act review covers lawful basis, notice, children's data, retention, user rights and breach handling.
- [ ] Self-declared age is described accurately and is not represented as identity verification.
- [ ] Mature content remains OFF unless all separate legal and technical gates are approved.

## Security verification on staging

- [ ] Anonymous and signed-in clients cannot read another user's DOB or age-policy state.
- [ ] Registration without DOB, with future DOB, or under 13 is rejected by database enforcement.
- [ ] Mature series/chapters are invisible while the platform switch is off, including direct anon API queries.
- [ ] Restricted media is stored only in the private bucket.
- [ ] Ineligible user receives 403 from mature media/cover routes; eligible access receives a short-lived signed URL.
- [ ] No private object is reachable through the public media hostname.
- [ ] Upload signing enforces ownership, MIME, size and rating-derived privacy.
- [ ] Duplicate polling does not duplicate or corrupt processing.
- [ ] Transient storage/database failure is retried; invalid media is marked failed.
- [ ] Account deletion permanently removes all required object versions.
- [ ] Admin portal uses separate host, MFA and audit logs.
- [ ] Security headers and rate limits are verified.

## Functional smoke test

- [ ] Home, Discover, series page and reader work on desktop and mobile.
- [ ] Registration, email confirmation, sign-in and sign-out work.
- [ ] Creator onboarding and legal consent recording work.
- [ ] Series and chapter creation/editing work.
- [ ] Cover upload is validated and displayed.
- [ ] Chapter upload is validated, marked ready, and publishable.
- [ ] Replace, reorder, remove and retry upload flows work.
- [ ] Scheduled publishing runs from cron.
- [ ] Reader modes and progress sync work.
- [ ] Library, follow, comments, ratings and notifications work.
- [ ] Reports, moderation and copyright case workflows work.
- [ ] Creator analytics work.

## Operations

- [ ] Custom domain attached and TLS active.
- [ ] `/api/health` reports ready on staging.
- [ ] Backup restore has been rehearsed.
- [ ] Rollback procedure tested.
- [ ] Runbooks match deployed code and environment names.
- [ ] Release commit tagged and source archive contains no secrets/build output.

**Do not deploy production while any required code, privacy, backup, legal or staging gate remains unchecked.**
