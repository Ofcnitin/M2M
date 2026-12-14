# Admin portal (priority 4)

Status: **implemented in source, not executed** (no Postgres, no `node_modules`, no Supabase project in the build sandbox). Unit tests: `tests/portal.test.ts` 10/10 in the sandbox. SQL: `supabase/tests/0035_admin_portal.sql` written, NOT run.

## Architecture
- **Same codebase, separate host.** `src/middleware.ts` + `src/lib/portal/host.ts` map `ADMIN_HOST` (e.g. `admin.yourdomain`) to the internal `/portal/*` routes. On the admin host the internal `/portal` namespace and ALL public `/api/*` routes are 404; on the public host `/portal` and the old `/admin` are 404. Without `ADMIN_HOST`: production fails closed (portal disabled); development exposes `/portal` on localhost.
- **Separate session.** Own cookie `m2m-admin-auth` (host-only, SameSite=Strict, Secure, 12 h) created by `portalSupabase()`; the public app's cookies are different and are never read. Absolute session age 12 h and per-admin `sessions_valid_after` (set by disable / role change / "Sign out everywhere" / MFA reset) are enforced on every request.
- **Bare shell.** The root layout renders only the portal content when the middleware-set `x-m2m-portal` header is present (clients cannot spoof it; the public path strips it): no public header/footer, support bubble, legal notice or Aura/Sakuga scripts. Note: reading `headers()` in the root layout makes every page render dynamically.
- **Response headers on the admin host:** `Cache-Control: no-store`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `frame-ancestors 'none'` CSP, HSTS in production, `/robots.txt` disallows all. A full script-src CSP with nonces is NOT done.

## Identity, authentication, MFA
- Admin identities are Supabase Auth users with a row in **`admin_users`** (migration 0035). **No public registration path exists**: provisioning is `scripts/provision-admin.mjs` (service key). Use a dedicated staff email; the script refuses emails that already exist. Public accounts remain Reader/Creator only; staff profiles are mirrored to a hidden role and never returned by the public profile RPCs.
- Login = email + password, then **mandatory TOTP** (`/mfa/enroll` the first time, `/mfa/verify` every sign-in), then a one-off **staff policy acknowledgement** (`ADMIN_POLICY_VERSION`; a separate flow from the public legal consent). A password-only session can never reach any page (unit-tested) and, because `is_admin()/is_staff()/admin_has()` require the JWT `aal2` claim, cannot pass any RLS policy or RPC either.
- Enrolment is only possible while the account has no verified factor, so a stolen password cannot add a second factor.
- **Lockout** (service-role RPCs, so it works before login): 5 failed passwords per email per 15 min (cleared by a success), 30 failures per IP per hour, 5 failed TOTP codes per admin per 15 min. Every failure returns the same message. Missing service key = login refused (fail closed).
- **Passkeys are NOT implemented**: Supabase MFA in this stack offers TOTP; add passkeys when Supabase supports them or via a separate WebAuthn layer.
- **Recovery:** (1) lost authenticator: another **super admin** uses Admins → "Reset two-factor" (removes factors, revokes sessions, audited); nobody can reset their own. (2) no super admin available: `scripts/admin-reset-mfa.mjs` with the service key (audited). (3) lost password: `scripts/provision-admin.mjs --email … --rotate-password`. There are no emailed reset links for staff by design.

## Authorisation (RBAC)
Roles → permissions are defined twice and checked equal by a unit test: SQL `admin_role_perms()` and `src/lib/portal/perms.ts`.
| Role | Permissions |
| --- | --- |
| super_admin | everything incl. `admins.manage` |
| admin | support, moderation, copyright, rating, orphans, user suspend, DOB correction, audit read |
| moderator | moderation, copyright, rating, user view |
| support | support tickets (read/reply), user view |
Every page and server action calls `requirePortal(perm)`, which re-checks login + MFA + policy and then asks the database (`admin_has`). Hidden navigation is cosmetic only. `is_admin()/is_moderator()/is_staff()` (used by ~15 existing policies/RPCs) now derive from `admin_users` + aal2; `is_support_staff()` = `support.read`, so support-only staff do not gain report-queue access. API clients cannot change `profiles.role` at all (`profiles_role_lock`).

## Audit
`admin_audit_log` is append-only (update/delete/truncate raise, even for the service role) and records actor, role, action, target, detail, IP and user agent. Logged: login steps, MFA, every moderation/copyright/rating/orphan/suspend/DOB/support action, support attachment views, admin management. Failed logins are logged without the email (hash prefix only). DOB values are never written to the portal log. If an audit write fails after an action succeeds it is reported to the server log, not silently ignored; there is no retention/archival job yet.

## Migrated functionality (nothing removed)
Old `/admin` (reports, copyright cases, unreferenced media, suspend/restore, rating override, DOB correction) → `/moderation`; old `/admin/support/*` → `/support`; attachment downloads for staff → `/support/attachment/[id]` on the admin host (the public API is unreachable there). The old pages and `src/lib/support-staff.ts` were deleted after migration.

## Deployment
1. DNS: point `admin.yourdomain` at the same deployment (Vercel/Cloudflare alias); set `ADMIN_HOST` and (optionally) `ADMIN_ALLOWED_IPS`; consider Cloudflare Access in front.
2. Apply migrations through 0044 (0035 introduces the portal). **Before applying:** existing admins/moderators are backfilled but will lose access until they enrol TOTP on the portal; make sure at least one super admin is provisioned and enrolled first (`provision-admin.mjs --role super_admin`), otherwise nobody can moderate.
3. Supabase Auth: enable MFA (TOTP); disable public "enable manual linking"/anonymous sign-ins; consider a short JWT expiry.
4. Run `npm run check:env` with production variables.

## Not done / open
Passkeys; nonce-based CSP; audit retention/export; per-IP lockout is DB-based only (put WAF rate limiting in front too); portal inactivity (idle) timeout; public-site login still accepts staff identities (use dedicated staff accounts); legal review of the staff policy text (priority 7); no browser/e2e tests of the portal flows; nothing here was run against a real Supabase project.
