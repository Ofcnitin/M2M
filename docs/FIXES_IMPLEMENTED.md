# Fixes Implemented

Everything here is committed code in this repository. External/account-side actions are
listed separately in `PRELAUNCH_CHECKLIST.md` and `RELEASE_VERIFICATION_REPORT.md`.

## Database (forward-only migrations)

- **`supabase/migrations/0025_security_privacy_killswitch.sql`**
  - `platform_settings` (single row) with `mature_content_enabled` default **false** and
    `active_age_policy_version`; `mature_content_enabled()`, `active_age_policy_version()`
    are the only read paths; `set_mature_content_enabled(enabled, reason)` is admin-only
    and audit-logged.
  - `is_mature_eligible(uid)` now requires the switch, a current-version acceptance and
    a timestamp; revoked from `anon`/`authenticated` (no probing). Added
    `is_mature_eligible_current()` for RLS/app.
  - `my_age_status()` returns the caller's own DOB/acceptance/eligibility — and nothing
    for anyone else.
  - `profiles`: table SELECT revoked; column grants for public columns only. DOB,
    verification and age-policy columns are no longer client-readable.
  - `series_read`, `series_is_public`, `chapter_is_public`: mature rows require
    eligibility **and** the switch; moderation-removed content is excluded.
  - `series_mature_guard`: non-admin clients cannot create or re-rate a series to
    `mature` while the switch is off.
  - `publish_chapter` / `publish_due_chapters`: mature chapters cannot be published or
    auto-published while the switch is off; the private-key guard is preserved.
  - `handle_new_user`: **DOB is mandatory**; impossible, future, >120-year and under-13
    dates are rejected at the trigger, so a direct Auth call cannot bypass the rule.
- **`0026_shared_rate_limit.sql`**: `rate_limit_counters` + `rate_limit_hit()` fixed
  window limiter shared by every instance.
- `supabase/config.toml` committed (no CI-time `supabase init`).
- Test scripts run **every** suite; added `0025_privacy_killswitch.sql`; fixtures updated
  for mandatory DOB; age suites explicitly enable the switch (and the new suite proves
  the disabled default).
- `scripts/supabase-stub.sql` creates the `anon`/`authenticated`/`service_role` roles so
  the plain-PostgreSQL harness actually works.
- New `scripts/test-db-embedded.mjs` + `npm run test:db:embedded` (rootless real
  PostgreSQL, no Docker, disposable database).

## Application

- **Hosting**: Next.js 15.5 + React 19, with `vinext` (Cloudflare's recommended Next.js
  on Workers path). `cloudflare.config.ts`, `vite.config.ts`, `dev:vinext`,
  `build:vinext`, `start:vinext`, `deploy:vinext`. `next dev`/`next build` still work.
- **Next 15 async APIs**: `params`, `searchParams`, `cookies()`, `headers()` awaited;
  `supabaseServer()` keeps a synchronous API via a lazy cookie adapter.
- **`src/lib/r2.ts`**: `R2_PRIVATE_BUCKET` mandatory and distinct; signing rejects a key
  whose `restricted/` prefix disagrees with the rating-derived privacy.
- **Uploads** (`sign`, `cover`, `resign`, `asset`): fail closed when the rating cannot be
  verified; mature uploads/replacements blocked while the switch is off; signing errors
  return 503 instead of falling back.
- **`src/lib/age.ts`**: eligibility and the switch are read through RPCs
  (`my_age_status`, `mature_content_enabled`); any error denies; new
  `mature_disabled` reason surfaced on `/age`.
- **`src/lib/rate-limit.ts`**: `rateLimitShared()`; wired into `/api/track` and
  `/api/progress`.
- **`src/app/api/health/route.ts`**: readiness endpoint reporting configuration presence
  (booleans only) and Supabase reachability; 503 when not ready; `no-store`.
- **`next.config.mjs`**: CSP now allows the font origins the stylesheet actually uses;
  adds `object-src 'none'`.

## Processor Worker

- `MEDIA_PRIVATE` is a required binding; a missing binding throws instead of falling back
  to the public bucket.
- Retryable (5xx/429/408/network) vs permanent failure classification; permanent
  failures are acknowledged so they cannot poison the queue.
- Pure key/classification helpers extracted to `src/policy.ts`.
- Own `package.json` scripts, `package-lock.json`, `tsconfig.json`, 6 tests with mocked R2
  and Supabase, and a Wrangler dry-run build in CI.
- `wrangler.toml` documents both buckets, both object-create notifications, the queues
  and the crons.

## Tests

- Unit tests: 78 passing (unchanged suites still pass).
- SQL: 26 migrations apply from empty; 8 suites pass on PostgreSQL 19.
- Worker: 6 tests pass.
- E2E: public/API journeys added under `e2e/` (Playwright, desktop + mobile projects).
- CI: lint, typecheck, unit, Next build, vinext build, DB, worker, e2e.

## Follow-up pass (offline sandbox — see verification caveat)
- **Worker**: an unresolvable content rating is now `Retryable` (-> backoff -> DLQ) instead of being acknowledged,
  which previously left the chapter stuck in `uploading`; configuration errors (`ConfigError`) are retried, never
  acknowledged; `assertEnv()` runs at the start of `queue()`/`scheduled()` (missing binding/secret or placeholder
  `SUPABASE_URL` fails the batch); the orphan scan now covers **both** buckets. Worker tests: 9/9 pass.
- **`0027_rate_limit_caller_scoped.sql`**: `rate_limit_hit()` was callable by any signed-in client with an
  arbitrary key (could exhaust another user's budget). The counter key is now prefixed with the caller's
  `auth.uid()` inside the function. Regression suite: `supabase/tests/0027_rate_limit.sql`.
- **Uploads**: `sign`, `cover`, `resign`, `asset` (PATCH + DELETE) now use the shared limiter
  (`RATE_LIMIT_UPLOAD_{SIGN,COVER,RESIGN,ASSET}_{LIMIT,WINDOW_MS}`).
- **Media/cover delivery**: signing failure returns 503 `no-store` (no uncaught 500); 403s are `no-store`.
- **CSP**: `connect-src` no longer allows arbitrary `https:` (R2 signed endpoints + Supabase only).

Verification caveat: this pass ran with no network. Only the Worker tests were executed (tsx). The route edits,
migration 0027 and its SQL suite have NOT been typechecked/linted/run — re-run `npm run typecheck`, `npm test`,
`npm run test:db:embedded` and `npm run build:vinext` before trusting them.

## Port pass (items carried over from the earlier "partial WIP" line)
- **Shared fail-closed decision** (`src/lib/upload-privacy.ts`, `src/lib/storage-config.ts`) now used by
  `uploads/{sign,cover,resign,asset}`; `r2.ts` validates BOTH buckets on every call (no default public bucket
  name), builds the S3 client lazily (no credentials needed at import/build time) and best-effort deletes can no
  longer throw on missing configuration.
- **Ordering fixes**: `resign` now checks the rating/switch BEFORE the state-changing RPC; `asset` PATCH verifies
  the NEW key's privacy BEFORE deleting the old object (previously the old object was deleted first).
- **Creator forms** no longer offer the "mature" rating while the platform switch is off (an already-mature
  series keeps the option so it can be re-rated).
- **`0028_registration_hardening.sql`** (+ `supabase/tests/0028_registration_hardening.sql`): strict `YYYY-MM-DD`
  DOB parsing; acceptance recorded only for the active policy version (no forged versions in
  `age_policy_acceptances`); `adult_confirmed_at` no longer set from client metadata.
- **Tests**: `tests/upload-privacy.test.ts`, `tests/storage-config.test.ts` (9 cases, pass); Worker 9/9 pass.

NOT re-run in this pass (no network): `npm ci`, lint, typecheck, Next/vinext builds, SQL suites (incl. 0027, 0028),
Playwright. Run them before release.

## Merge pass (closes the remaining open items from both lines of work)
- **`0029_write_abuse_limits.sql`** (+ `supabase/tests/0029_write_abuse_limits.sql`): comments and reports are written
  by browsers directly through PostgREST, so a route limiter cannot cover them. Triggers now cap comments
  (20 / 10 min, 200 / day per user), reports (10 / hour, 50 / day, and no duplicate report of the same target
  within a day) and bound report text length. Applies regardless of client.
- **Copyright form**: per-IP (5 / hour) and platform-wide (200 / hour) shared limits added on top of the per-email
  cap, so rotating the email address no longer evades the limit.
- **Registration**: DB trigger already rejects bad DOBs (0025 + 0028); hosted Auth throttles are configured in the
  Supabase dashboard (documented) and mirrored for local use in `supabase/config.toml [auth.rate_limit]`.
- **Media migration script — data-loss bug fixed**: `privateBucketName()` fell back to the PUBLIC bucket, so
  `--execute` with `R2_PRIVATE_BUCKET` unset would have copied objects to a `restricted/` key inside the public
  bucket and then deleted the originals. Both buckets are now required and must differ (applies to dry-run,
  execute and rollback).
- **`scripts/check-env.mjs`** (`npm run check:env`): production configuration gate (missing / placeholder /
  dev values, equal buckets, secrets under `NEXT_PUBLIC_`, CDN pointing at the private bucket). Prints names only.
  Verified by running it against empty and inconsistent environments (both exit 1).
- **Authenticated/backend e2e**: `e2e/staging.spec.ts` drives a real Supabase stack with the anon key only:
  DOB rules (missing, blank, free-form, impossible, future, under-13, exactly-13), anon cannot select DOB/age
  columns or call `is_mature_eligible` / `rate_limit_hit`, mature switch reads false, an authenticated adult sees
  no mature rows, oversized reports rejected. New CI job `e2e-backend` runs it against a disposable local
  `supabase start`. Skipped automatically when no stack is configured. One sign-up-form check added to the public
  spec.

## Residual items (accepted or external — not silently closed)
- CSP still allows `'unsafe-inline'` for scripts/styles. Nonce-based CSP changes every page to dynamic rendering and
  its behaviour under vinext cannot be verified offline, so it was not attempted blind. Mitigations in place:
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, no `eval`.
- `img-src` still allows `https:` (external avatar URLs); tightening needs a product decision on avatars.
- Browser UI journeys requiring email confirmation and R2 uploads (creator studio, upload, publish, reader,
  moderation, scheduled publishing) still need a staging stack with R2; they are not faked.
- Cloudflare deployment, Supabase production configuration, legal review, operator / Grievance Officer details.

## Verification status of THIS archive
Executed here (no network): Worker tests 9/9; app unit tests 76 pass (+ `discovery.test.ts` cannot load `next`);
`check-env.mjs` behaviour; `node --check` on the migration script.
NOT executed here: `npm ci`, lint, typecheck, Next/vinext builds, every SQL suite (0025–0029 included),
Playwright. Run `npm run lint && npm run typecheck && npm test && npm run test:db:embedded && npm run build:vinext`
and `supabase start` + `e2e/staging.spec.ts` before relying on this archive.

## Round 3 — fixes from the first real verification run (2026-12-01, Node 24, network available)
Result before this round: app install/lint/typecheck/unit tests/next build/vinext build PASS; worker install/typecheck/tests PASS;
migrations 0001–0029 applied on PostgreSQL 16.9; 10/11 SQL suites PASS.
- **qa001 vs 0029 (real inconsistency)**: 0029 rejected ANY second report by the same reporter on the same target within a
  day, but qa001 legitimately has a reader file `'spam'` then `'copyright'` on one series. `0030_report_duplicate_rule.sql`
  narrows the rule to an identical (target, reason) repeat; the hourly/daily caps are unchanged. `0029` suite updated
  (identical reason rejected; different reason allowed).
- **verify-all.sh**: (a) embedded-postgres refused to run as root → `createPostgresUser` is now enabled automatically when
  `process.getuid() === 0`; (b) the vinext build's generated root `.wrangler/deploy/config.json` broke the later wrangler
  dry-run → worker steps now run BEFORE the vinext build and `.wrangler` is cleared first; (c) `playwright install
  --with-deps` failed on an apt lock → falls back to a plain `playwright install chromium`.
- **Playwright web-server timeout**: readiness probe `/` renders against the dummy Supabase URL and can stall. New dependency-free
  liveness route `GET /api/live` (excluded from the Supabase middleware) is used instead; timeout raised to 240 s.
  (Cause was not proven on the reporter's VM — this is the most likely one; if it still times out, run
  `npm run build && npm run start -- --port 3100` by hand and send the console output.)
Still unverified: browser e2e, backend-contract e2e (needs Docker + Supabase CLI), staging/R2/Cloudflare, legal items.
