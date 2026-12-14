# Environment Variables

Values are configured separately for local, staging and production. Never commit credentials.

## Application public values

| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Public anon key; RLS remains the security boundary |
| `NEXT_PUBLIC_CDN_URL` | yes | Public delivery hostname for ordinary media only |
| `NEXT_PUBLIC_IMAGE_TRANSFORMS` | no | Cloudflare image transformations, if enabled |

## Application server-only values

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_SERVICE_KEY` | yes | Supabase service-role secret; server only |
| `ANALYTICS_SALT` | production | Daily-rotating analytics hash salt |
| `B2_REGION` | yes | Account bucket region, e.g. `eu-central-003` after dashboard verification |
| `B2_ENDPOINT` | yes | Exact regional endpoint: `https://s3.<region>.backblazeb2.com` |
| `B2_APPLICATION_KEY_ID` | yes | Dedicated Multi-Bucket B2 application key ID, restricted to both M2M bucket IDs |
| `B2_APPLICATION_KEY` | yes | Dedicated B2 application key secret; needs `listFiles`, `readFiles`, `writeFiles`, `deleteFiles` |
| `B2_PUBLIC_BUCKET` | yes | Public-read bucket for ordinary media |
| `B2_PRIVATE_BUCKET` | yes | Private bucket for restricted media; must differ from public |
| `B2_PUBLIC_BASE_URL` | yes | HTTPS delivery hostname for public bucket only; must match `NEXT_PUBLIC_CDN_URL` exactly |

B2 credentials must never use a `NEXT_PUBLIC_` prefix. The private bucket must not have a public hostname or CDN route. Do not enable mature content during initial launch.

## Processor Worker — B2

The separate processor Worker uses the same B2 endpoint, region and bucket names as the app, plus its own server-side credentials:
- `B2_ENDPOINT`
- `B2_REGION`
- `B2_APPLICATION_KEY_ID` (secret)
- `B2_APPLICATION_KEY` (secret)
- `B2_PUBLIC_BUCKET`
- `B2_PRIVATE_BUCKET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY` (secret)

It runs scheduled polling; it does not use R2 bindings or Cloudflare Queues. See [Worker deployment](WORKER_DEPLOYMENT.md). The worker validates separate bucket names and the exact HTTPS regional endpoint at startup.

## Other application variables

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_FETCH_TIMEOUT_MS` | no | Supabase request timeout |
| `RATE_LIMIT_TRACK_LIMIT` / `_WINDOW_MS` | no | Track API rate limit |
| `RATE_LIMIT_PROGRESS_LIMIT` / `_WINDOW_MS` | no | Progress API rate limit |
| `GROQ_API_KEY` | optional | Support AI provider |
| `GROQ_MODEL` | no | Support AI model |
| `SUPPORT_AI_ENABLED` | no | Support AI kill switch |
| `SUPPORT_AI_DAILY_LIMIT` | no | Daily support AI quota |
| `ADMIN_HOST` | production | Separate admin hostname; unset disables portal |
| `ADMIN_ALLOWED_IPS` | no | Optional admin IP allowlist |
| `NEXT_PUBLIC_SITE_URL` | optional | Public site origin |

## Validation

Run `npm run check:env` with the target environment loaded. It checks required names, placeholders, endpoint/region consistency, bucket separation, matching public delivery hostnames and secret-prefix safety without printing secret values.
