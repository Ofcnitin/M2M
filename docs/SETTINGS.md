# Settings (`/settings`)

One signed-in page consolidating user settings. `/notifications` now only lists notifications and links here.

| Section | Storage | Notes |
| --- | --- | --- |
| Account & profile | Server: `profiles.display_name`, `profiles.biography` | Server action; validated by `lib/profile-input.ts` (name 1-50, bio up to 500, control characters stripped). RLS `profiles_update_own` + `profiles_guard` still apply. Email, username and joined date are shown read-only |
| Appearance (System / Light / Dark) | Device: `localStorage m2m-theme` | "System" removes `data-theme`, so the CSS `prefers-color-scheme` rule and live OS changes apply. The header toggle shows the effective theme and stays in sync |
| Reading (width, fit, background, page gap) | Device: `localStorage m2m:reader:v1` | Same key and defaults the reader already used (now in `lib/reader-settings.ts`, with validation of stored JSON) |
| Notifications | Server: `notification_preferences` | Moved from `/notifications`, same action and data |
| Content preferences | Server: `profiles.show_mature_content`, `profiles.excluded_warnings` | Moved from `/notifications`. Age policy (SEC-007) is unchanged: this never grants mature access |
| Privacy & security | Server session | "Sign out other devices" (`auth.signOut({ scope: "others" })`) |
| Accessibility | Device: `m2m-motion`, `m2m-contrast` | "Always reduce motion" adds to, and never overrides, the OS request. High contrast raises muted text to full ink |

An inline script in the layout applies theme, motion and contrast before first paint to avoid a flash.

## Completed in priority 6 (source written; not executed end to end)
| Gap | Implementation |
| --- | --- |
| Username change, avatar and banner upload, profile visibility and privacy controls | `/settings/profile` (priority 1, see docs/PROFILES.md); linked from Account & profile and Privacy & security |
| Cross-device preference sync | Table `user_preferences` (0036, RLS own row, validated). `PrefsSync` (root layout) syncs theme, reduce motion, contrast and reader layout for signed-in users. **No device/server clock comparison:** a local change not yet saved (`m2m-prefs-dirty`) is pushed and wins; otherwise the server row is applied. The dirty flag is cleared only if no newer change happened while saving, and a change made mid-sync triggers one more sync. `m2m-prefs-owner` records which account the device's values belong to: on a shared device a different account never inherits them (it pulls its own row, or resets to defaults if it has none). Failures back off for 60 s. Signed-out visitors stay device-local and their choices are adopted at the next sign-in only when that account has no row. **Interface sound stays per device.** Applying remote values never marks a local change (no ping-pong) |
| Password change | `/settings/security`: re-authenticates with the current password (throw-away client, signed out with scope `local` so it does not end the user's sessions), validates the new one (`lib/password.ts`: 8-72 bytes, not common, not containing email/username, not equal to current), rate-limited 5 per 15 min, then signs out every other session. If Supabase "Secure password change" is enabled it may reject `updateUser` without a reauthentication nonce: disable that option or tell me to switch to the nonce flow |
| Active sessions | `list_my_sessions()` / `revoke_my_session()` (0036) read the hosted `auth.sessions` table through SECURITY DEFINER functions; UI shows device (from user agent), last active, masked IP, "This device"; sign out one or all others. A revoked device cannot renew its session; an already-issued access token may work until it expires. **The auth.sessions access must be verified on a real Supabase project** |
| Account deletion | Request with username + password + acknowledgement; `account_deletion_requests` (0036) with a 14-day grace period; profile hidden from everyone else and from follow/list RPCs immediately; cancel by signing in until the erasure actually starts (the processor re-checks that the request still exists and is due before it deletes any object and again before the Auth delete; a cancel that lands within the last seconds of a purge can still lose the race); staff accounts excluded. After the date the processor Worker's cron (`runAccountPurge`) deletes avatars/banners and support attachments in R2, then the auth user through the Auth admin API, cascading profile, library, follows, comments, tickets and a creator's series/chapters (their media objects are removed by the existing cleanup queue) |

## Still open / honest limits
- **Legal records:** deleting the auth user cascades `legal_acceptances` (0031) too. Whether acceptance records must be kept (anonymised) after deletion is a legal decision handled in priority 7.
- The Privacy Policy still says deletion requests go to the operator; its text needs updating after legal review (priority 7).
- No email confirmation of a deletion request or password change (the app has no outbound email), no "forgot password" flow, no data export.
- Session list/revoke, the purge Worker and the Auth-admin delete have never run against Supabase/R2; the worker logic is unit-tested with stubbed R2 and fetch (3/3).
- The one-hour residual of a revoked session's access token is inherent to JWT-based sessions.
