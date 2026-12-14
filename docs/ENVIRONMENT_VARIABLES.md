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
| `B2_APPLICATION_KEY_ID` | yes | Dedicated, bucket-scoped B2 application key ID |
| `B2_APPLICATION_KEY` | yes | Dedicated B2 application key secret |
| `B2_PUBLIC_BUCKET` | yes | Public-read bucket for ordinary media |
| `B2_PRIVATE_BUCKET` | yes | Private bucket for restricted media; must differ from public |
| `B2_PUBLIC_BASE_URL` | yes | HTTPS delivery hostname for public bucket only |

B2 credentials must never use a `NEXT_PUBLIC_` prefix. The private bucket must not have a public hostname or CDN route. Do not enable mature content during initial launch.

## Processor Worker — migration incomplete

The processor currently still uses native Cloudflare R2 bindings. It is **not compatible with B2 yet** and must not be deployed against B2 until the processor migration lands.

Target processor configuration will use the same B2 credentials and bucket names as the application, plus:
- `SUPABASE_URL` variable
- `SUPABASE_SERVICE_KEY` secret
- Scheduled reconciliation (no Event Notifications dependency)
- Version-aware deletion for retention and erasure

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

Run `npm run check:env` with the target environment loaded. It checks required names, placeholders, endpoint/region consistency, bucket separation and secret-prefix safety without printing secret values.
