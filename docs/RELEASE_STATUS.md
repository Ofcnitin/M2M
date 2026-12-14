# Release status (14 Dec 2026)

The 14 Dec validation run applies migrations `0001`–`0044` to a disposable embedded PostgreSQL database and passes all 22 SQL suites. It also passes application typecheck and unit tests, worker typecheck and tests, Wrangler dry-run build, lint (with existing image optimization warnings), Cloudflare/Vite build, and both dependency audits. The Next.js production build currently fails in this Windows sandbox with `EPERM` while creating generated `.next` route directories, despite retrying with one build CPU and the webpack build worker disabled. Public browser checks from the earlier run passed 10 desktop/mobile journeys; signup checks were skipped by design. Live staging journeys and production checks require real service credentials and were not run.

## Fixed in this pass
| Issue | Fix |
|---|---|
| Lint, typecheck and `next build` failed as shipped (stale eslint-disable, missing `dom.iterable`, test typing) | `pdf-render.ts`, `tsconfig.json`, `AuraControls.tsx`, `aura-controls.test.tsx` |
| Nobody could change their username (0032 revoked a function its own trigger calls) | `0038` |
| `/settings/profile` read columns clients cannot read and bounced every signed-in user to login | `0040` `my_profile_settings()` + page |
| Profile biography, headline, location, banner and follower counts readable by anyone regardless of visibility | `0040` column revokes; creator page reads the bio through `get_public_profile()` |
| Ticket owners could read attachments added to internal staff notes (and download them) | `0041` policy, `0041` suite |
| Stale fixtures in the 0005, 0017, 0032 SQL suites | updated |
| Deployment docs still said migrations end at 0031 and told operators to promote admins by editing `profiles.role` | README + deployment docs now include migrations through 0044 and `scripts/provision-admin.mjs` |

## New
Accent colour (8 presets + hex code) and app-name styles 1–6: `docs/APPEARANCE.md`, migration `0039`.

Header and navigation rearrangement with a floating Liquid Glass dock (Library, Studio, Settings): `docs/NAVIGATION.md`. No migration. 32 navigation tests and 16 glass tests that measure the rendered pixels (each runs on a phone and a desktop profile).

## Still open (unchanged, needs decisions, people or a real environment)
- Chapter upload quarantine-and-finalize (replay of signed upload URLs), PDF import (pdfjs-dist + assets, large/encrypted/malformed files, mobile), account-deletion races and creator ownership, user data export, orphan-scanner cursor, CSP without `unsafe-inline`, admin passkeys / idle timeout / audit export.
- Legal review of Terms, Privacy and Guidelines by Indian counsel; verify operator name/alias and grievance process, address-disclosure requirements, and age-assurance approach. Mature content stays disabled.
- Production verification (Supabase settings, R2 private buckets and signed URLs, Workers/queues, env, domain, backups and restore drill, monitoring, rate limits) and a manual end-to-end journey including admin MFA.
- A green GitHub Actions run on the current commit and a deployed-version check (CI pins Node 22 in `.github/workflows/ci.yml`; `.nvmrc` and `engines` now pin it locally; the run itself cannot be checked from here).
- Migrations `0039`–`0044` have not been applied to staging or production; only `0038` is known to be on `m2m-staging`.

## 14 Dec 2026 update

The Terms & Conditions page was expanded and policy version 2026-12-14 was published in migration 0042. Migration 0044 publishes version 2026-12-14.1 with the operator/contact disclosure. All 44 migrations and 22 SQL suites pass on the disposable embedded PostgreSQL harness. The harness now forces UTF-8 on Windows and shuts down its temporary server cleanly. Terms remain a legal draft pending qualified counsel and operator details.

Migration 0043 adds database write guards for current Terms, Privacy and Guidelines consent; destructive deletes remain available. The Terms, Privacy, Guidelines and Copyright pages now identify Nick Cartos as the solo project operator/contact, publish the supplied email and Instagram handle, and do not publish a postal address.

The app and processor dependency trees report zero npm audit vulnerabilities. App lint, typecheck and unit tests pass; one app unit test is skipped by design. Processor typecheck and all 14 processor tests pass. Lint reports existing `<img>` optimization warnings. All 44 migrations apply and all 22 SQL suites pass on disposable embedded PostgreSQL. The Cloudflare/Vite production build passes, but the Next.js build currently fails in this Windows sandbox with `EPERM` creating generated route folders, even with one CPU and the webpack build worker disabled. Browser verification used CI dummy public Supabase settings: 10 executed desktop/mobile public journeys and the desktop WebGL dock smoke check passed; signup checks were skipped by design. The full visual and live staging suites were not completed.

Direct deployment is not ready. Wrangler is unauthenticated, the connected `m2m-production` Supabase project is inactive, and required production environment values are absent; these services were intentionally left untouched. Code-level release work is also still open: upload quarantine/finalization and replay protection, robust PDF import, account-deletion race and creator-ownership fixes, user export, orphan-scanner cursor, a CSP without `unsafe-inline`, and admin passkeys/idle timeout/audit export. Legal counsel must review the policies and confirm operator designation, address disclosure and grievance handling. Staging/prod E2E, domain and bucket/queue setup, backups/restore, monitoring, rate limits, GitHub Actions, and deployment verification remain outstanding. Do not deploy until these issues are resolved and the production checklist is completed.
