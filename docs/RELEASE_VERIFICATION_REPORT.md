# Release Verification Report

Environment: Freebuff cloud worktree, Linux, Node 24.22.1, npm 11.19.1, no root/Docker.
Date: 2026-11-30.

## Executed here (actual results)

| Check | Command | Result |
|-------|---------|--------|
| Dependency install (app) | `npm ci` | ✅ 0 |
| ESLint | `npm run lint` | ✅ 0 (warnings only: `<img>` suggestions and two hook-dependency warnings that predate this work) |
| TypeScript (app) | `npm run typecheck` | ✅ 0 |
| Unit tests | `npm test` | ✅ 78/78 pass |
| Next.js production build | `npm run build` | ✅ 0, all 22 pages + 10 route handlers emitted |
| Cloudflare/vinext Workers build | `npm run build:vinext` | ✅ 0, `dist/` produced, API + dynamic routes present |
| vinext compatibility scan | `npx vinext check` | 96% compatible; only `next/image` is partially supported (the app does not use `next/image`) |
| Migrations from empty DB | `npm run test:db:embedded` | ✅ all 26 migrations applied on PostgreSQL 19 |
| SQL suites | `npm run test:db:embedded` | ✅ 8/8 suites pass (0005, 0012, 0015, 0016, 0017, 0023, 0025, qa001) |
| Worker install | `npm ci` in `workers/processor` | ✅ 0 |
| Worker typecheck | `npm run typecheck` | ✅ 0 |
| Worker tests | `npm test` | ✅ 6/6 pass (mocked R2 + Supabase) |
| Worker Wrangler validation | `npx wrangler deploy --dry-run` | ✅ MEDIA + MEDIA_PRIVATE bindings resolved |
| E2E (API-level specs) | `npx playwright test -g "security headers\|health endpoint"` | ✅ 4/4 pass (desktop + mobile projects) |
| E2E (browser specs) | `npx playwright test` | ⛔ blocked in this sandbox: Chromium cannot start (`libglib-2.0.so.0` missing; no root to install system libraries). The specs are committed and CI installs browser deps (`playwright install --with-deps chromium`). |

## Not executed here (external prerequisites)

These are **not** claimed as passing:

- Deployment to Cloudflare (no account credentials).
- Application against a live Supabase project (no project credentials).
- Authenticated end-to-end journeys (registration→email confirmation→creator→upload→
  publish→reader→moderation) — require staging Supabase + R2.
- Browser e2e on a host with Chromium system libraries.
- Mature-content enablement and legal review.

## Known limitations / follow-ups

1. The CSP still allows `'unsafe-inline'` for scripts/styles (Next.js inline bootstrap
   and the reader's inline style). Tightening to nonces is a follow-up, not a release
   blocker.
2. `next dev`/`next build` and the `vinext` build are both supported. Production should
   run the vinext Worker; if a future Next upgrade breaks vinext compatibility, run
   `npx vinext check` before upgrading (documented in `PRODUCTION_DEPLOYMENT.md`).
3. The orphan scan is bounded per run (40 pages) and restarts from the beginning each
   day; very large buckets need a stored cursor (documented in the Worker source).
4. Individual rate-limit tuning may need adjustment after observing real traffic.
