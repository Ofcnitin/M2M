# M2M

Independent comic publishing and reading platform.

## Stack

- **App**: Next.js 15.5 (App Router), React 19, Tailwind.
- **Hosting**: Cloudflare Workers using vinext (`cloudflare.config.ts`).
- **Data**: Supabase Postgres, Auth and RLS.
- **Media on the B2 migration branch**: Backblaze B2 S3-compatible storage, separate public/private buckets and a B2-backed processor.
- **Processor**: separate scheduled Cloudflare Worker for image validation, publishing, cleanup, account purge and orphan scanning.

The B2 work is isolated on `feature/backblaze-b2-storage`; `main` is not changed by this migration. The app build supports an isolated staging Worker name through `M2M_WORKER_NAME`; the default production name remains `m2m-web`.

## Quick start

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Fill local environment values only. Do not use production secrets for local development.

## Commands

| Command | Purpose |
|---|---|
| `npm run lint` / `npm run typecheck` | Static checks |
| `npm test` | App unit tests |
| `npm run build` | Next.js build |
| `npm run build:vinext` | Cloudflare Worker bundle |
| `npm run test:db:embedded` | All migrations and SQL suites on disposable PostgreSQL |
| `npm run worker:typecheck` / `worker:test` / `worker:build` | Processor checks |
| `npm run test:e2e` | Browser journeys |
| `npm run verify:all` | Full local verification script |

## Security model

- DOB and age-policy state are protected at the database column-privilege level.
- Registration requires DOB and database-side minimum-age enforcement.
- Mature content is OFF by default and requires a separate audited administrative action.
- Restricted media must be stored in a physically private B2 bucket and delivered only through authenticated, eligibility-checked routes using short-lived signed URLs.
- Upload and processing paths fail closed when ownership, content rating or storage privacy cannot be established.
- The browser CDN hostname and server B2 public base URL must match.

See `docs/SECURITY_CHECKLIST.md`, `docs/AGE_POLICY.md` and `docs/AUDIT_REPORT.md`.

## Database

The B2 branch includes migrations through `0047_b2_cover_upload_jobs.sql`. Always inspect `supabase migration list` and the hosted project's migration state before applying anything. Never run `db reset` against a hosted project. See `docs/DATABASE_MIGRATION_GUIDE.md`.

Repository notes contain conflicting historical Supabase region details. Verify the live project's ref and region in the Supabase dashboard before deployment; do not rely on an old note.

## Deployment status

**Not production-ready until staging verification is complete.** The B2 app adapter, processor, durable cover jobs, version-aware deletion, environment validation and B2 deployment runbooks are implemented on the feature branch. CI checks are run against the latest branch commit; a green CI result does not replace real B2 and hosted Supabase tests.

Before production:
1. Verify the exact Supabase project and migration history; apply migration 0047 to staging.
2. Configure a public-read B2 bucket for ordinary content and a separate private bucket for restricted media. The previously observed buckets were both private, so public delivery still needs an intentional access-policy decision.
3. Create scoped B2 credentials and configure app/processor Worker variables and secrets.
4. Deploy separate staging Workers and run authenticated upload, reader, processor, deletion and browser journeys.
5. Complete legal, backup/restore, monitoring, domain and security gates in `docs/PRELAUNCH_CHECKLIST.md`.

See `docs/BACKBLAZE_B2_MIGRATION_PLAN.md` and `docs/PRODUCTION_DEPLOYMENT.md`. Do not enable mature content as part of initial deployment.

## Feature set

Authentication, creator onboarding, series and chapter management, direct chapter uploads, reader modes, reading progress, library, discovery/search, ratings, likes, comments, reports, notifications, moderation, copyright cases, creator analytics and scheduled publishing.

## UI effects and third-party components

M2M retains its Sakuga VFX controls and selected Aura Clash UI components. See `docs/AURA_CLASH_INTEGRATION.md` and `public/aura-clash/LICENSE`.
