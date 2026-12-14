# M2M

Independent comic publishing and reading platform.

## Stack

- **App**: Next.js 15.5 (App Router), React 19, Tailwind.
- **Hosting**: Cloudflare Workers using vinext (`cloudflare.config.ts`).
- **Data**: Supabase Postgres, Auth and RLS.
- **Media (current main implementation)**: Cloudflare R2 with separate public/private bucket support.
- **Media (migration branch target)**: Backblaze B2 S3-compatible storage, public/private buckets and polling-based processor. This migration is not complete and must not be deployed yet.
- **Processor**: separate Worker for image validation, scheduled publishing, cleanup, account purge and orphan scanning.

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
- Restricted media must be stored in a physically private bucket and delivered only through authenticated, eligibility-checked routes using short-lived signed URLs.
- Upload and processing paths fail closed when ownership, content rating or storage privacy cannot be established.

See `docs/SECURITY_CHECKLIST.md`, `docs/AGE_POLICY.md` and `docs/AUDIT_REPORT.md`.

## Database

The repository includes migrations through `0046` on this branch. Always inspect `supabase migration list` and the hosted project's migration state before applying anything. Never run `db reset` against a hosted project. See `docs/DATABASE_MIGRATION_GUIDE.md`.

The hosted Supabase project previously recorded for M2M is `ahmlyplusekptxuiffxs` in `eu-west-1` (Ireland). Verify this in the Supabase dashboard before deployment; do not rely on older docs that mention Mumbai.

## Deployment status

**Not production-ready yet.** The main application code has CI coverage, but live deployment has not been completed. The B2 migration branch is still implementation work: the app and processor currently contain R2-specific code, the polling processor is not yet implemented, and the Backblaze buckets observed so far are both private.

Do not deploy this branch until:
1. B2 app and processor adapters are implemented and tested.
2. Polling reliably discovers and processes both chapter assets and covers.
3. Version-aware deletion and account purge are verified.
4. Full CI and staging end-to-end tests pass.
5. The canonical deployment runbook and environment inventory match the final code.

See `docs/BACKBLAZE_B2_MIGRATION_PLAN.md`, `docs/PRELAUNCH_CHECKLIST.md` and `docs/RELEASE_VERIFICATION_REPORT.md`.

## Feature set

Authentication, creator onboarding, series and chapter management, direct chapter uploads, reader modes, reading progress, library, discovery/search, ratings, likes, comments, reports, notifications, moderation, copyright cases, creator analytics and scheduled publishing.

## UI effects and third-party components

M2M retains its Sakuga VFX controls and selected Aura Clash UI components. See `docs/AURA_CLASH_INTEGRATION.md` and `public/aura-clash/LICENSE`.
