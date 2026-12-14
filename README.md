# M2M

Independent comic publishing and reading platform. Next.js (App Router) on Cloudflare
Workers, Supabase Postgres/Auth/RLS, Cloudflare R2 for media.

## Stack

- **App**: Next.js 15.5 (App Router, RSC, Server Actions), React 19, Tailwind.
- **Hosting**: [vinext](https://vinext.dev) — Cloudflare's recommended Next.js-on-Workers
  path (`cloudflare.config.ts`; OpenNext no longer supports Next 14). `next dev` and
  `next build` still work.
- **Data**: Supabase (Postgres, Auth, RLS). 26 migrations.
- **Media**: two R2 buckets — public (CDN) and **private** (mature, gated signed URLs).
- **Processor**: a separate Worker for image validation, scheduled publishing, cleanup
  and the dry-run orphan scan.

## Quick start

```bash
npm ci
cp .env.example .env.local   # fill in Supabase + R2 values
npm run dev                  # http://localhost:3000
```

Migrations: apply `supabase/migrations/0001…0044` to your project (see
`docs/DATABASE_MIGRATION_GUIDE.md`). Create the first administrator once with a dedicated staff identity (there is no public admin sign-up; the admin portal then asks for TOTP, see `docs/ADMIN_PORTAL.md`):
`SUPABASE_SERVICE_KEY=… NEXT_PUBLIC_SUPABASE_URL=… node scripts/provision-admin.mjs --email staff@yourdomain --role super_admin --label "Your name"`

## Commands

| Command | What it does |
|---------|--------------|
| `npm run dev` | Next.js dev server |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | Unit tests (78) |
| `npm run build` | Next.js production build |
| `npm run test:db:embedded` | All migrations + all SQL suites on a disposable PostgreSQL (no Docker) |
| `npm run test:db` | Same, using the local Supabase CLI (Docker) |
| `npm run build:vinext` | Cloudflare Workers bundle (`dist/`) |
| `npm run start:vinext` | Run the built Worker locally |
| `npm run deploy:vinext` | Deploy the app Worker (needs `npx cf auth login`) |
| `npm run worker:typecheck` / `worker:test` / `worker:build` | Processor Worker |
| `npm run test:e2e` | Playwright public journeys (needs `npx playwright install chromium`) |

## Security model (v9)

- **DOB privacy**: `profiles` no longer exposes `date_of_birth`, verification or
  age-policy columns to clients at the column-privilege level. Own state is read through
  `my_age_status()`; eligibility is computed server-side.
- **Registration**: DOB is mandatory and 13+ is enforced in the database trigger, so a
  direct Auth call cannot bypass the form.
- **Mature content is OFF platform-wide by default** (`platform_settings`). It is enforced
  in RLS, publishing (including scheduled), upload signing and Worker processing, and an
  admin must enable it explicitly with an audited reason. Self-declared age is documented
  as self-declaration — not identity verification.
- **Media**: restricted assets live in a separate private bucket, require
  `restricted/` keys, and are delivered only through gated endpoints that re-check
  eligibility and issue ≤300 s signed URLs. There is no public-bucket fallback.
- **Uploads** fail closed when a content rating cannot be verified.

See `docs/SECURITY_CHECKLIST.md` and `docs/AUDIT_REPORT.md`.

## Documentation

- `docs/AUDIT_REPORT.md` — findings, causes, repairs
- `docs/FIXES_IMPLEMENTED.md` — what changed
- `docs/PRODUCTION_DEPLOYMENT.md` — Cloudflare + Supabase setup
- `docs/ENVIRONMENT_VARIABLES.md` — env inventory
- `docs/DATABASE_MIGRATION_GUIDE.md` — local → staging → production
- `docs/SECURITY_CHECKLIST.md`
- `docs/WORKER_DEPLOYMENT.md`
- `docs/BACKUP_RECOVERY_RUNBOOK.md`
- `docs/PRELAUNCH_CHECKLIST.md` — including unresolved legal/operator blockers
- `docs/RELEASE_VERIFICATION_REPORT.md` — what was actually executed
- `docs/AGE_POLICY.md`, `docs/MEDIA_MIGRATION.md`, `docs/DEPLOYMENT_RUNBOOK.md`,
  `docs/SECURITY.md` — supporting detail

## Feature set (unchanged by the v9 hardening)

Auth (DOB-gated registration, email confirmation), creator onboarding, series
create/edit/delete with genres, tags, warnings and covers, chapters with drag-and-drop
upload, retry, reorder, replace, remove, preview, schedule, publish/unpublish, reader
(vertical/page, progress sync, resume), library, discovery/search/sorting, ratings,
likes, comments, reports, notifications + preferences, admin moderation, copyright cases
with creator response, creator analytics, and a processor Worker with cleanup/orphan scan.

## Status

The code is buildable and the database migrates from empty. Deployment, live Supabase
verification and the legal/operator inputs are external release steps — see
`docs/PRELAUNCH_CHECKLIST.md` and `docs/RELEASE_VERIFICATION_REPORT.md`.


## UI effects and third-party components

M2M retains its existing Sakuga VFX controls. Selected creator workflows also use Aura Clash UI (MIT): chapter image dropzone, upload progress meter, chapter publish action, destructive hold-to-confirm controls, share-link copy control, and success/error toast host. The integration keeps upload validation and storage on M2M's existing APIs; Aura Clash only supplies presentation and interaction surfaces. Audio is muted, the full-screen field is disabled, and native fallbacks are used when reduced motion is requested. See `docs/AURA_CLASH_INTEGRATION.md` and `public/aura-clash/LICENSE`.
