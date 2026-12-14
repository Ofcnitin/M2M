# Processor Worker Deployment

`workers/processor` is a **separate deployment** from the website Worker. It validates
uploaded images, records processing state, publishes scheduled chapters, drains R2
cleanup jobs and runs the dry-run orphan scan.

## One-time account setup (release owner)

```bash
cd workers/processor
npx wrangler login
npx wrangler queues create m2m-uploads
npx wrangler queues create m2m-uploads-dlq
npx wrangler r2 bucket create m2m-media
npx wrangler r2 bucket create m2m-media-private
npx wrangler r2 bucket notification create m2m-media         --event-type object-create --queue m2m-uploads
npx wrangler r2 bucket notification create m2m-media-private --event-type object-create --queue m2m-uploads
npx wrangler secret put SUPABASE_SERVICE_KEY
```

Edit `wrangler.toml`: the real bucket names for `MEDIA` and `MEDIA_PRIVATE`. `SUPABASE_URL` is
intentionally not committed; pass it per environment with `wrangler deploy --var SUPABASE_URL:https://<ref>.supabase.co`
(or the dashboard). Without it the Worker refuses to run. The private binding is **required** — the Worker throws rather than
process restricted media through the public bucket.

Then `npx wrangler deploy`.

Staging: duplicate the block with `name = "m2m-processor-staging"`, staging queues,
staging buckets and staging Supabase URL/secret. Never point staging at the production
private bucket.

## Environment contract

| Kind | Name | Notes |
|------|------|-------|
| R2 | `MEDIA` | public bucket |
| R2 | `MEDIA_PRIVATE` | private bucket, mandatory, no public domain |
| var | `SUPABASE_URL` | project URL |
| secret | `SUPABASE_SERVICE_KEY` | service role |
| consumer | `m2m-uploads` | `max_retries = 6`, DLQ `m2m-uploads-dlq` |
| cron | `*/5 * * * *` | `run_scheduled_jobs` + cleanup drain |
| cron | `0 3 * * *` | dry-run orphan scan |

## Behaviour

- Key shapes: `<series>/<chapter>/<uuid>.(jpg|png|webp)` and
  `<series>/cover/<uuid>.(jpg|png|webp)`, optionally prefixed `restricted/`.
- Bucket selection comes from the owning series' `content_rating`; `restricted/` keys
  resolve to `MEDIA_PRIVATE`; unknown rating + ordinary key is skipped (fail closed).
- Validation: signature/type match, dimensions, size, MIME equality with the authorised
  upload. Failures mark the asset `failed` and move the chapter to `failed` rather than
  leaving it stuck.
- Duplicate deliveries are idempotent (already `ready`/`failed` rows are skipped).
- Retryable errors (5xx/429/408/network) back off and eventually reach the DLQ;
  permanent errors are acknowledged.
- Covers are only pointed at after validation; the previous cover is deleted from the
  bucket resolved by the same rating.

## Local development and verification

```bash
cd workers/processor
npm ci
npm run typecheck
npm test                    # 6 tests, mocked R2 + Supabase
npm run build               # wrangler deploy --dry-run
npm run dev                 # local Worker (see .dev.vars below)
```

`.dev.vars` (git-ignored):
```
SUPABASE_URL="https://<project>.supabase.co"
SUPABASE_SERVICE_KEY="<service-role-key>"
```

## Rollback

`npx wrangler rollback` (or redeploy the previous commit). Queue messages that were
already acknowledged are not replayed; anything in the DLQ can be inspected and re-sent
after a fix.
