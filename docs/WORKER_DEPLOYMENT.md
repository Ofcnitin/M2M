# Processor Worker Deployment — Backblaze B2

The processor is a separate Cloudflare Worker. It uses the B2 S3-compatible API and scheduled polling; it has no R2 bindings and no queue consumer.

## Required environment

Set these as Worker variables/secrets for each environment:

| Name | Type | Purpose |
|---|---|---|
| `B2_ENDPOINT` | variable | Regional HTTPS endpoint, e.g. `https://s3.eu-central-003.backblazeb2.com` |
| `B2_REGION` | variable | B2 region, e.g. `eu-central-003` |
| `B2_PUBLIC_BUCKET` | variable | Ordinary media bucket |
| `B2_PRIVATE_BUCKET` | variable | Restricted media bucket; must be different |
| `B2_APPLICATION_KEY_ID` | secret | Dedicated B2 application key ID |
| `B2_APPLICATION_KEY` | secret | Dedicated B2 application key secret |
| `SUPABASE_URL` | variable | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | secret | Supabase service-role key |

Use a dedicated **Multi-Bucket Application Key** restricted to the public and private media bucket IDs; do not use the master key. Grant only `listFiles`, `readFiles`, `writeFiles`, and `deleteFiles`. In particular, `deleteFiles` is required for deleting a specific object version, while `writeFiles` is required for ordinary name-based deletes. Keep the key server-side; never put it in a `NEXT_PUBLIC_` variable. Do not grant key-management or bucket-administration capabilities.

## Local setup

```bash
cd workers/processor
npm ci
cp .dev.vars.example .dev.vars
# Fill in real non-production values in .dev.vars
npm run typecheck
npm test
npm run build
npm run dev
```

Never commit `.dev.vars`.

## Scheduling

Wrangler schedules:
- `*/5 * * * *`: scheduled chapter publishing, pending chapter validation, cover job processing, cleanup, and due account deletion.
- `0 3 * * *`: dry-run orphan scan of both B2 buckets.

No B2 Event Notifications or Cloudflare Queues are required. Polling is the source of truth:
- Chapter uploads are discovered from pending `chapter_assets` rows.
- Cover uploads are registered through `register_cover_upload` before the signed upload URL is returned. The Worker leases jobs through `claim_cover_upload_jobs`, so overlapping cron invocations do not claim the same job.
- The database series cleanup trigger queues replaced covers and removed assets.

## Privacy and deletion guarantees

- The owning series' database `content_rating` determines bucket selection. An unresolved rating fails closed.
- Mature/restricted content is read only from `B2_PRIVATE_BUCKET`; there is no public-bucket fallback.
- Covers are validated for signature, MIME, dimensions and the exact authorised byte size before `series.cover_url` is changed.
- Cleanup enumerates B2 object versions and delete markers and deletes each version. Key-only deletion is not treated as permanent erasure.
- Orphan scanning records candidates only; it never deletes them automatically.
- Account purge removes all versions in the account's public avatar/banner and private support prefixes before requesting Auth deletion.

## Migration / staging requirements

The code and CI checks do not provision buckets, set bucket access, create B2 keys, apply hosted migrations, or deploy the Worker. Before staging:
1. Apply migration `0047_b2_cover_upload_jobs.sql` to the staging Supabase database.
2. Configure staging B2 buckets and a least-privilege key.
3. Confirm ordinary-media bucket delivery is public-read (only if intended); keep restricted bucket private.
4. Set the environment above in the Worker dashboard or Wrangler secrets/vars.
5. Deploy to staging and test signed uploads, chapter validation, cover replacement, mature/private isolation, cleanup of multiple object versions, and account deletion.
6. Keep mature-content access disabled unless the separate SEC-007 launch gate has been approved.

Do not point staging at production Supabase or production buckets. Do not deploy production until staging verification and explicit release approval.

## Commands

```bash
npx wrangler deploy
npx wrangler deployments list
npx wrangler tail
```
