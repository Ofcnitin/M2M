# Universal profiles (`/u/username`)

Status: **implemented in source, not yet executed end to end** (see "Verification" below).

| Piece | Where |
| --- | --- |
| Schema, guards, RPCs | `supabase/migrations/0032_universal_profiles.sql` (additive; reuses `profiles`, `creator_profiles`, `follows`, `library`, `reading_progress`) |
| Public page | `/u/[username]` (tabs via `?tab=`: overview, comics (creators), activity, lists, favourites, about), `/u/[username]/followers`, `/following` |
| Editor | `/settings/profile` (username, display name, headline, bio, location, creator links, privacy, avatar/banner upload) |
| Uploads | `POST /api/profile/image` (signed PUT, key built server-side as `avatars|banners/<uid>/<uuid>.ext`), `POST /api/profile/image/commit` (server reads size + magic bytes from R2, deletes invalid objects, then attaches), `DELETE` removes |
| Username check | `GET /api/username/check?u=` (signed-in, rate limited) |
| Follow | `follow_user()` / `unfollow_user()` RPCs; counters maintained by trigger with fixed lock order |
| Favourites | `favourite_series` table + `FavouriteButton` on the series page (cap 100) |

## Rules enforced in the database
- Usernames: `^[a-z0-9_]{3,30}$`, no leading/trailing/double `_`; reserved list; look-alike skeleton (0→o, 1/i→l, 3→e, 5→s, `_` removed, rn→m, vv→w) blocks impersonation; one change per 30 days; old names held 90 days; history in `username_history`. Signup never fails: a reserved/look-alike name is replaced by a random one.
- Clients cannot edit `follower_count`, `following_count`, `username_changed_at`, creator `verified_at/verified_by`, `role`, or point `avatar_url`/`banner_url` at anything except their own `avatars|banners/<uid>/<uuid>.(jpg|png|webp)` key.
- Public account types are Reader and Creator. Admin accounts (`role='admin'`) and suspended accounts are never returned by the profile RPCs.
- Reading activity, reading lists and favourites are **off by default** and are only returned by `get_profile_collections` when the owner enabled them (or to the owner).

## Known limits (stated plainly)
- `profiles_read using (true)` (0001) is unchanged, so `profile_visibility` is enforced by the RPCs and pages, not by raw table reads. Display name/bio/avatar of a "private" profile remain readable through direct PostgREST queries until profile reads are moved behind the RPC.
- Avatars/banners are public media with no mature gating; they are subject to the Community Guidelines. There is no automated image moderation.
- Profile image content check is magic bytes + size, not a decode; there is no re-encode or EXIF strip yet.
- Not built from the reference design: the left sidebar, badges and achievements (no data model exists for them), "Downloads", storage quota card.
- Notifications: `new_follower` already exists (0004/0010) and fires on follow.

## Verification status
- Unit tests `tests/profiles.test.ts` (8) and `tests/profile-view.test.ts` (4): 12/12 pass when run with Node's type stripping in the sandbox. They have not been run through `npm test` (no `node_modules` offline).
- `supabase/tests/0032_universal_profiles.sql` is written but NOT executed (no Postgres).
- Pages, routes and components are NOT type-checked, built, or browser-tested (no `next` installed offline). Mobile responsiveness is by Tailwind classes only, unverified.
