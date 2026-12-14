# M2M baseline report v2 (baseline: M2M(sss).zip)

Checkpoint: `CHECKPOINT_M2M_sss_baseline.zip` (byte-identical copy of the upload). No source has been modified yet.

## Environment (blockers, not code defects)
- Sandbox network is disabled. `npm ci` fails (npm "Exit handler never called"); `node_modules` is absent (no `next`, `vite`, `@types/node`).
- No Postgres/psql, so migrations 0001-0031 and `supabase/tests/*.sql` (incl. `0031_legal_consent.sql`) were NOT executed.
- Node v22.23.5 present. `tsc --noEmit` ran but its errors are all missing-module/types errors caused by the absent install; it proves nothing about the code.
- NOT executed: ci, typecheck (valid), lint, test, test:db, worker:*, build, test:e2e. No pass counts exist for these. The only earlier numbers are the previous report's 110 unit tests / 109 pass (its own claim; one env failure in discovery.test.ts).

## Verified against source (Priority 1: profiles)
| Area | Actual state |
| --- | --- |
| `profiles` | id, username (unique, `^[a-z0-9_]{3,30}$`), display_name, avatar_url, biography, role enum (reader/creator/admin), suspended, created_at + age/consent columns. No banner, no privacy/visibility columns, no username-change history |
| `creator_profiles` | user_id, creator_slug, portfolio_url, social_links jsonb, publishing_status, terms_accepted_at. No verification status |
| `follows` | PK (user_id, creator_id), self-follow check, `new_follower` notification (unique index + trigger). No follower/following counters, no lists UI, writes go straight from browser via `FollowButton` |
| Routes | `/creator/[slug]` exists (display name, bio, portfolio, series, follow). `/u/[username]` does NOT exist. `/settings` edits display name + bio only |
| Guards | `profiles_guard` blocks role/suspended/DOB changes by non-admins (0021). Column-level select grants in 0025 must be re-read before adding columns |
| Username | Signup trigger has collision retry (0019/0028). No reserved-name list, no confusable/impersonation check, no availability endpoint |
| Avatar/banner | `avatar_url` column exists; no upload path for it. R2 upload code is chapter/cover only (`api/uploads/*`) |
| Public role | enum still includes `admin`; /admin is a single 165-line page on the main app |

## Missing (all of P2-P5 confirmed absent)
Support bubble/tickets, Groq assistant, separate admin portal/MFA, ZIP/PDF upload, username change, avatar/banner upload, account deletion, privacy controls, cross-device preference sync.

## Proposed additive migration 0032 (not yet written)
- `profiles`: banner_key, profile_visibility, show_reading_activity, show_favourites, show_following, username_changed_at; counters via `follow_counts` maintained by trigger (or counted with index on follows(creator_id)).
- `username_reserved`, `username_history` (old names blocked from reuse for impersonation protection).
- `creator_profiles.verified_at/verified_by` writable only by service role/admin.
- `favourite_series`, RLS for all; follows RLS/rate limits; follower/following list RPCs honouring privacy.
- Image upload route for avatar/banner reusing `lib/r2.ts` with magic-byte + size checks.
- Tests: SQL suite 0032, unit tests for username validation, e2e for /u/username.

## Status
Priority 1 is NOT started in code; nothing in P1-P8 is marked complete.
