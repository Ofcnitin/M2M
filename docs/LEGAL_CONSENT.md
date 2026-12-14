# Legal consent gate

## What it does
Signed-in users (readers and creators alike) who have not accepted the current **Terms & Conditions**, **Privacy Policy** and **Community & Content Guidelines** are redirected to `/welcome` before they can use the app. Creators are also asked to accept a newer **Creator Publishing Terms** version when one is published. Each document is a separate, explicit checkbox; **Accept and continue** records them, **Decline** signs the user out.

Age verification (`/age`, `age_policy_acceptances`) is untouched and remains a separate step; `tests/legal.test.ts` asserts that migration 0031 contains no age-related column or logic.

## Data (migration `0031_legal_consent.sql`)
- `legal_policy_versions(kind, version, effective_at, review_status)`: published versions. Everything is seeded as `draft`: **none of these documents has had legal review**, and nothing here claims compliance.
- `policy_acceptances(user_id, kind, version, accepted_at)`: one row per user per version; unique; updates blocked by trigger; no client insert/update/delete (privileges revoked). History is preserved when a new version is published.
- `my_pending_policies()` (what the caller still owes) and `accept_policies(jsonb)` (records acceptance). The server takes versions from the database, never from the form, and the function only accepts the *current* version of a kind, so stale or invented versions cannot be recorded.
- Accepting `creator_terms` also updates `creator_profiles.terms_version`/`terms_accepted_at`, keeping the existing publishing-consent record in sync.

## Publishing a new policy version
1. Add a migration inserting the new `(kind, version, effective_at)` row (never edit applied migrations).
2. Bump `src/lib/legal.ts` (and update the page text). `tests/legal.test.ts` checks the 0031 baseline and latest version migration.
3. Deploy. Every user without an acceptance row for the new version is gated on their next request; old acceptances stay.

## How the gate works
`src/middleware.ts` calls `my_pending_policies()` for signed-in users on non-exempt paths and caches a pass in an httpOnly cookie (`m2m_consent`, one hour). The cookie is only a cache: acceptance evidence is the database row, and no RLS policy or RPC reads the cookie. Exempt paths: `/welcome`, `/terms`, `/privacy`, `/guidelines`, `/login`, `/auth`, `/api/*`.

## Known limits and decisions needed
- **Anonymous first visit is not gated (decision taken).** A server-side record needs a user ID, and blocking signed-out readers would hurt the experience. Signed-out visitors instead get a small dismissible notice (`LegalNotice`) linking to the documents; it is explicitly not consent evidence. Real consent is recorded when they sign in or register and pass `/welcome`. Revisit if counsel requires stronger signed-out consent.
- **Existing users are all re-prompted once** after deployment (they have no acceptance rows).
- **The gate is a page-level gate, not an API/RLS boundary.** The middleware fails open (and logs) if the consent RPC errors, so a missing migration cannot lock everyone out. Enforcing creator terms at the database for publishing (e.g. in `publish_chapter`) is not done yet.
- Admin portal legal/access flow: not built (admin portal is a later phase).
- `/terms`, `/privacy` and the new `/guidelines` are placeholder summaries flagged "Draft — needs legal review".
- **Not executed:** `supabase/tests/0031_legal_consent.sql` and the migration itself were written without a local Postgres. Run `npm run test:db` before deploying.

## Terms update (2026-12-14)
The expanded draft was published as terms version 2026-12-14 by migration 0042. The operator/contact disclosure is published as version 2026-12-14.1 for Terms, Privacy and Guidelines by migration 0044, prompting existing users to accept the revised drafts. Nick Cartos is the current legal operator name used by the owner of this solo project and the contact for operator and grievance enquiries (nickcartos@gmail.com, Instagram `@_the.m2m`). No separate legal team is appointed; one may be appointed if the project grows. No postal address is published at the operator's request. Counsel must verify operator identity/alias, address-disclosure requirements, jurisdiction and grievance handling before launch.
