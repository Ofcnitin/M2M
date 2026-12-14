# M2M v9 — Independent Audit Report

Audited: the extracted repository at its v9 state (26 migrations, Next.js app, processor
Worker, SQL/TS test suites, docs, CI). Every finding below was confirmed by reading the
*effective* schema after all migrations, by executing the migration chain on a real
PostgreSQL 19 instance, and/or by running the app/Worker builds. Repairs are in
`FIXES_IMPLEMENTED.md`; verification results are in `RELEASE_VERIFICATION_REPORT.md`.

Severity: **C**ritical (security/data), **H**igh (release blocker), **M**edium,
**L**ow/cosmetic.

## Security & privacy

| # | Sev | Location | Cause | Repair | Verification |
|---|-----|----------|-------|--------|--------------|
| S1 | C | `0001` `profiles_read using (true)` + `0015`/`0023` columns | RLS is row-level; adding `date_of_birth`, `age_verification_*`, `age_policy_*` to a publicly readable table exposed every user's DOB and acceptance state to anon/authenticated clients with the public key. | `0025`: table SELECT revoked; column-level grants only for public columns. Own DOB/acceptance reachable only through `my_age_status()` (no arguments, keyed on `auth.uid()`). | `0025_privacy_killswitch.sql` executes as anon/user B and asserts failure; `has_column_privilege` checks. |
| S2 | C | `profiles`/app | DOB was optional in `handle_new_user` (0023), so direct Supabase Auth calls bypassed the form rule. | `0025` re-issues `handle_new_user`: DOB required, parseable, not future, <120y, and 13+ enforced in the trigger. | Suite asserts missing/impossible/future/implausible/under-13 all fail and a valid signup succeeds. |
| S3 | C | No global mature switch | Mature access depended only on per-user eligibility; docs required it to stay off until legal review. | `platform_settings.mature_content_enabled` (default **false**) + `mature_content_enabled()`; enforced in `is_mature_eligible`, `series_read`, `series_is_public`, `chapter_is_public`, publish/scheduled publish, the series rating guard, app eligibility, upload signing, and the processor. | Suite asserts: hidden from anon and from eligible adults while off; visible to an eligible adult after an audited admin enablement; creator cannot create/re-rate to mature while off. |
| S4 | H | `is_mature_eligible(uuid)` | Executable by any authenticated user → could probe another account's age status. | `0025` revokes it from `anon`/`authenticated` (service/internal only) and adds `is_mature_eligible_current()` for policies/app. | Suite asserts the call fails as authenticated. |
| S5 | H | `src/lib/r2.ts` | `privateBucket()` silently fell back to the public bucket name; restricted media could be stored/served from the public bucket. | `R2_PRIVATE_BUCKET` is mandatory, must differ from `R2_BUCKET`, throws otherwise; `signUploadForPrivacy`/`signDownloadForPrivacy` reject key/privacy mismatch. | Unit-tested mismatch paths; app typecheck/build. |
| S6 | H | `api/uploads/*` | Rating lookup failure/null was treated as *public* (fail-open) in sign/resign/asset. | All four routes fail closed with 409 when the rating cannot be verified; mature routes are blocked while the switch is off; signing errors return 503. | Code review + typecheck; behaviour documented for staging integration test. |
| S7 | H | `workers/processor` | `MEDIA_PRIVATE` was optional and fell back to `MEDIA`; both-bucket notifications were not required; every failure was retried. | Binding mandatory (throws), retryable vs permanent classification, tests prove mature keys never touch `MEDIA`. | 6 processor tests incl. missing-binding and 5xx retry. |
| S8 | M | `next.config.mjs` + `globals.css` | CSP blocked Google Fonts while the CSS imported them. | Explicitly allow `fonts.googleapis.com` (style) and `fonts.gstatic.com` (font); `object-src 'none'` added. | E2E header assertion. |
| S9 | M | `src/lib/rate-limit.ts` | Per-instance memory limiter only — ineffective across Workers/serverless instances. | `0026` DB-backed fixed-window counter + `rateLimitShared()` used by `/api/track` and `/api/progress`, with safe in-memory fallback. | SQL suite asserts allow/deny boundary; unit tests unchanged. |
| S10 | L | `age` cookie | `m2m_adult` legacy cookie existed. | Kept as a UX hint only; every decision reads the DB. Commented and tested as non-authoritative. | `tests/age.test.ts` "cookie/forgery irrelevance". |

## Hosting & build

| # | Sev | Location | Cause | Repair |
|---|-----|----------|-------|--------|
| H1 | H | repo root | No deployable Cloudflare configuration for the website (only the processor had wrangler config). Next 14 was on the unsupported OpenNext path. | Migrated to the Cloudflare-recommended **vinext** path. vinext requires React 19, which Next 14's peer range forbids, so Next was upgraded to 15.5 with the async `params`/`searchParams`/`cookies`/`headers` changes (mechanical, no behaviour change). `cloudflare.config.ts` + `vite.config.ts` are now the application deployment config, separate from `workers/processor/wrangler.toml`. |
| H2 | M | `tsconfig.json` | Workers excluded from root typecheck with no replacement. | Worker has its own `tsconfig.json`, lockfile, typecheck, tests and Wrangler build in CI. |
| H3 | M | CI | No lint, no worker pipeline, no e2e, DB tests were a hardcoded subset. | Four CI jobs: app (lint/typecheck/unit/Next build/vinext build), database (all migrations + all suites), worker, e2e. |

## Database & reliability

| # | Sev | Location | Cause | Repair |
|---|-----|----------|-------|--------|
| D1 | H | `publish_chapter`/`publish_due_chapters` | No mature-switch guard; also re-issued functions had drifted across migrations. | Final definitions in `0025` include the switch and the private-key guard; verified by executing every migration in order. |
| D2 | M | `scripts/test-db.sh` | Ran 6 of 7 suites; depended on `supabase init`. | Runs every `supabase/tests/*.sql`; committed `supabase/config.toml`; added a Docker-free embedded-Postgres harness (`npm run test:db:embedded`). |
| D3 | M | `series_is_public`/`chapter_is_public` | Ignored moderation removal and mature rating. | Re-issued with `removed_by_moderation` and the mature gate. |
| D4 | L | Stale docs | README/runbooks described older hosting and migration counts. | Rewritten (see README and this docs set). |

## Product completeness

Routes and core flows exist and are wired (registration incl. DOB/policy, onboarding,
series/chapter lifecycle, upload retry/replace/reorder, publishing and scheduling,
reader + progress, library, ratings, comments, notifications/preferences, admin
moderation, copyright, analytics). No dead controls were found in the audited paths.
Not verified end-to-end against a live Supabase in this environment — see
`RELEASE_VERIFICATION_REPORT.md` for the explicit remaining external test matrix.

## Not defects / intentionally unchanged

- Individual rating scores remain private to their author (aggregate on the series).
- The retired provider-based age verification RPC intentionally raises.
- Mature media requires the `restricted/` key convention; legacy rows are fixed by
  `scripts/migrate-mature-media.mjs`, not by weakening delivery.
