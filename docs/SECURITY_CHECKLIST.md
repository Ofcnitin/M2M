# Security Checklist

Status legend: ✅ implemented & verified in this repository · 🟡 code complete, needs a
staging/live check · ⛔ external prerequisite (not code).

## Data protection

- ✅ DOB / age-verification / age-policy columns are **not** selectable by `anon` or
  `authenticated` (column privileges; verified by SQL suite).
- ✅ Own age state only via `my_age_status()` (no user-id argument).
- ✅ `is_mature_eligible(uuid)` no longer executable by clients (no probing).
- ✅ Individual rating scores private; aggregates public.
- ✅ Claimant contact details on copyright cases not granted to creators.
- ✅ Service-role key server-only; never imported by client components; `/api/health`
  reports presence only.

## Mature content

- ✅ Global switch `mature_content_enabled` defaults **false**; enforced in eligibility,
  `series_read`, `series_is_public`, `chapter_is_public`, publishing (manual and
  scheduled), series rating changes, upload signing and Worker processing.
- ✅ Self-declaration is documented as self-declaration — not identity verification.
- ✅ The `m2m_adult` cookie authorises nothing.
- ✅ Enabling requires an admin + reason + audit row.
- ⛔ Legal review of the age-assurance model before enabling.

## Media

- ✅ Separate public/private R2 buckets; `R2_PRIVATE_BUCKET` mandatory and distinct.
- ✅ No public-bucket fallback anywhere (app or Worker).
- ✅ Mature assets must use `restricted/` keys; delivery rejects mismatches (403).
- ✅ Signed download URLs ≤300 s; redirects carry `Cache-Control: private, no-store`.
- ✅ Eligibility is re-checked on every `/api/media` and `/api/cover` request.
- ✅ Upload signing fails closed on lookup/rating errors.
- ✅ Processor requires `MEDIA_PRIVATE`; object-create notifications required on both
  buckets.
- 🟡 Confirm the private bucket has no public domain/CDN route on the live account.

## Application

- ✅ CSP (with the font origins the CSS needs), `nosniff`, `DENY`, referrer policy,
  permissions policy, `object-src 'none'`.
- ✅ Open-redirect guard on `?next=` (`safeNext`).
- ✅ Rate limiting: shared DB limiter + in-memory fallback on abuse-prone routes.
- ✅ Input validation with zod on API bodies; DB constraints and RPC validation.
- ✅ Ownership/role checks in RPCs and RLS; no client writes to `chapter_assets`,
  publication state, analytics or notification rows.
- ✅ Upload size/MIME validation client-side, at signing, and byte-level in the Worker.
- ✅ Append-only admin audit log.
- 🟡 CSRF: mutations are same-site cookies + server actions/route handlers; no
  cross-site form posts are accepted for state changes. Reconfirm after any new
  integration.
- 🟡 Add HSTS at the edge once the custom domain is live.

## Operations

- ✅ Secrets never committed; `.env.example` names only; `.dev.vars` git-ignored.
- ✅ `/api/health` readiness without secret disclosure.
- ✅ Backups/restore procedure documented.
- 🟡 Verify email confirmation, redirect URLs and Rate limits on the production project.
- ⛔ Rotate any key that has ever been pasted into a chat, document or ticket.
