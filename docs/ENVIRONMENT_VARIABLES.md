# Environment Variables

The definitive inventory. “Build” = needed when bundling the app (public values are
inlined by Next/vinext). “Runtime” = read by the Worker at request time.

## Application — public (safe to expose)

| Name | Required | Where | Purpose |
|------|----------|-------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | build+runtime | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | build+runtime | Public anon key; RLS is the gate. |
| `NEXT_PUBLIC_CDN_URL` | yes | build+runtime | Public CDN domain of the **public** bucket. Never the private bucket. |
| `NEXT_PUBLIC_IMAGE_TRANSFORMS` | no | build | `true` to use Cloudflare Image Transformations on the public CDN. |

## Application — server only (never `NEXT_PUBLIC_`)

| Name | Required | Where | Purpose |
|------|----------|-------|---------|
| `SUPABASE_SERVICE_KEY` | yes | runtime secret | Service role. Bypasses RLS — server code only (`analytics.ts`, media signing paths). |
| `ANALYTICS_SALT` | yes in prod | runtime secret | Salt for the daily-rotating analytics visitor hash. |
| `SUPABASE_FETCH_TIMEOUT_MS` | no | runtime var | Deadline for server-side Supabase calls (500-60000). Default 8000 ms for server components/actions, 5000 ms in middleware. An unreachable backend then fails fast into the pages' empty/error states instead of hanging the request. |
| `R2_ACCOUNT_ID` | yes | runtime secret | R2 S3 endpoint account id. |
| `R2_ACCESS_KEY_ID` | yes | runtime secret | R2 access key. |
| `R2_SECRET_ACCESS_KEY` | yes | runtime secret | R2 secret. |
| `R2_BUCKET` | yes | runtime | Public bucket name. |
| `R2_PRIVATE_BUCKET` | **yes** | runtime | Private bucket name. Must differ from `R2_BUCKET`; missing => restricted uploads/downloads fail closed (no public fallback). |
| `RATE_LIMIT_TRACK_LIMIT` / `_WINDOW_MS` | no | runtime | `/api/track` limit (default 60 / 60 s). |
| `RATE_LIMIT_PROGRESS_LIMIT` / `_WINDOW_MS` | no | runtime | `/api/progress` limit (default 120 / 60 s). |

There is **no environment variable that can enable mature content**. It is a database
setting (`platform_settings.mature_content_enabled`, default false) changed only through
the audited admin RPC. Missing or unreadable configuration means disabled.

## Processor Worker (`workers/processor`)

| Name | Kind | Purpose |
|------|------|---------|
| `SUPABASE_URL` | var (`wrangler.toml`) | Supabase project URL. |
| `SUPABASE_SERVICE_KEY` | secret | Service role for status updates. |
| `MEDIA` | R2 binding | Public bucket. |
| `MEDIA_PRIVATE` | R2 binding (**required**) | Private bucket. Missing binding throws; never falls back. |
| queue `m2m-uploads` | consumer | Object-create events. |
| queue `m2m-uploads-dlq` | dead-letter | Poison messages. |
| crons `*/5 * * * *`, `0 3 * * *` | trigger | Publishing/cleanup; daily orphan scan. |

For local Worker development use `workers/processor/.dev.vars` (git-ignored):
```
SUPABASE_URL="https://<project>.supabase.co"
SUPABASE_SERVICE_KEY="<service-role-key>"
```
Never commit `.dev.vars`, `.env.local` or any real key. The repository contains no
secrets; `.env.example` has names only.

## Validation

- `/api/health` reports presence booleans for all required server config, whether the two
  bucket names differ, and Supabase reachability. It returns 503 until everything is
  configured and never echoes a value.
- The upload routes reject restricted media when `R2_PRIVATE_BUCKET` is missing, and the
  processor throws — both fail closed rather than using the public bucket.


## Configuration gate
`npm run check:env` (scripts/check-env.mjs) validates the target environment (names only, never values). Run it in the
deploy job with the production variables loaded; it fails on missing/placeholder values, equal buckets, `NEXT_PUBLIC_`
secrets, or a CDN URL pointing at the private bucket.

## Support AI (priority 3)
| Variable | Required | Notes |
| --- | --- | --- |
| `GROQ_API_KEY` | for the assistant | Server-only secret. Without it the assistant answers "not available" and offers a ticket |
| `GROQ_MODEL` | no | Defaults to `llama-3.3-70b-versatile`; confirm the model is still offered on your Groq account |
| `SUPPORT_AI_ENABLED` | no | `false` is a kill switch |
| `SUPPORT_AI_DAILY_LIMIT` | no | User messages per user per 24 h (default 60) |
| `SUPPORT_AI_RATE_LIMIT` / `_WINDOW_MS` | no | Per-user burst limit via `rateLimitFromEnv` (default 8 per minute) |
Attachments for tickets reuse `R2_PRIVATE_BUCKET`; avatars/banners reuse the public bucket.

## Admin portal (priority 4)
| Variable | Required | Notes |
| --- | --- | --- |
| `ADMIN_HOST` | production | Bare hostname of the admin portal, e.g. `admin.yourdomain`. Unset in production = portal disabled and `/admin` + `/portal` return 404 on every host |
| `ADMIN_ALLOWED_IPS` | no | Comma-separated allowlist; non-listed IPs get a 404 |
| `SUPABASE_SERVICE_KEY` | yes (already required) | Used by the portal only for login lockout bookkeeping and MFA recovery; never sent to the browser |

## ZIP/PDF import (priority 5)
No environment variables. PDF import additionally needs the self-hosted pdf.js files (`npm run vendor:pdfjs`, see docs/ZIP_PDF_IMPORT.md).
