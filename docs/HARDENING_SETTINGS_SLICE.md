# Hardening pass: settings slice (4 Dec 2026)

Scope: settings sync, password/session/deletion pages, migration 0036, account-purge worker, ZIP import parser (read only).
**Not verified:** `npm ci`, `next lint`, full `tsc`, `next build`, the `supabase/tests/*.sql` suites, e2e and anything against R2/Cloudflare were NOT run (no network or Docker in the review environment). What did run: the pure-logic tests (settings-sync 8/8, worker purge 5/5), compiled with a standalone `tsc` and executed with `node --test`. Edited TSX files were only parse-checked.

## Fixed in this pass
| # | Problem | Fix |
| --- | --- | --- |
| 1 | Cancelling a deletion right after the due date could still lose the account: the purge listed due accounts, then deleted R2 objects and the Auth user without re-checking | Worker re-checks the request still exists and is due before touching R2 and again before the Auth delete (`stillDue`); 2 new tests |
| 2 | Prefs sync leaked between accounts on a shared device (account B could inherit or push account A's local choices) | `m2m-prefs-owner`; a different account pulls its own row or resets to defaults |
| 3 | Prefs sync lost updates: a change made while a sync was in flight was skipped, then marked as synced with the server timestamp | Dirty flag cleared only if unchanged after the save; mid-flight changes re-run once |
| 4 | Sync compared the device clock with the server clock, so a skewed clock could overwrite newer settings either way | Decision now uses the dirty flag, no clock comparison; 60 s back-off after failures instead of retrying on every focus |
| 5 | Password change and deletion told the user "other devices were signed out" even if that call failed | Result is checked; a warning is shown on failure |
| 6 | `verifyPassword` could throw on an Auth/network outage (unhandled error inside a server action) | try/catch, treated as not verified |
| 7 | Deletion page said "cancel before the date" although cancel works until the purge starts | Copy matches real behaviour |

## Verified on a real Supabase project (staging, 5 Dec 2026)
Migrations 0001-0036 were applied in order to a fresh free Supabase project, then the advisor and targeted tests were run (all test transactions rolled back).

**Found and fixed**
1. **0035 failed on any fresh database** (`relation "admin_audit_log" already exists`: 0009 already creates it). 0035 now evolves the existing table (nullable actor/target, role/ip/user-agent columns, permission-based read policy, truncate guard). Its original `actor_id ... references auth.users on delete set null` was dropped on purpose: it would try to UPDATE rows the append-only trigger forbids changing, so deleting any audited user would fail. The repo file `0035_admin_portal.sql` is corrected; if you already applied the old one anywhere, it cannot have succeeded.
2. **`purge_support_ai(int)` was callable by every signed-in user** (deletes all AI-support conversations older than 7 days). Supabase grants EXECUTE to `authenticated` by default, so `revoke ... from public, anon` is not enough for service-only functions. Fixed in the new migration `0037_rpc_exposure_hardening.sql`.
3. **`assert_series_media_private(uuid)` leaked storage keys** of any mature series to any signed-in user. It now answers only for the owner, staff or the service role (0037).
4. 0037 also removes trigger-only functions from the RPC surface and pins `search_path` on the 14 functions the advisor flagged. Signup, follows (counters, notifications) and comments were re-tested after the revokes.

**Verified working against the real auth schema (0036):** `list_my_sessions` (current session flagged), `revoke_my_session` (other session deleted, current one refused), `user_preferences` RLS (own row only, 512-byte reader limit), account deletion (14-day date, repeat request keeps the date, hidden from other users, visible to the owner, due list readable only by the service role, cancel works).

**Still open**
- The `supabase/tests/*.sql` suites were not run (about 150 KB of SQL; run `bash scripts/test-db.sh` locally, or tell me to feed them through the connector).
- Remaining advisor items are intentional: 8 tables with RLS and no policy (service-role-only tables) and the user-facing SECURITY DEFINER RPCs that check permissions inside.
- Enable "leaked password protection" and MFA (TOTP) in the Supabase dashboard before using the admin portal.

## Needs a decision or a real project (not changed)
1. ~~Verify the session functions on real Supabase~~ done (see above). Still to run: all SQL suites (they never ran in the baseline: initdb EACCES).
2. **Supabase "Secure password change"**: if enabled, `updateUser({password})` can be rejected without a reauthentication nonce (documented in SETTINGS.md).
3. **Re-auth rate limit**: every password check signs in from the web server's IP, so GoTrue's per-IP sign-in limit is shared by all users. Check the project's Auth rate limits (or move to the nonce flow) before launch.
4. **Residual race**: a cancel landing between the worker's second check and the Auth delete, or after avatars were already removed, cannot be undone. A DB-side lock (`select ... for update` inside one RPC) would close it. Proposal only, as migrations stay frozen until the baseline passes.
5. **Suspended / flagged accounts can delete themselves**, which cascades their series and comments and removes moderation evidence. Policy call: hold the purge for suspended accounts or accounts with open reports/copyright cases.
6. **Creators with a team**: deleting the owner cascades the whole series, including co-creators' chapters. Needs ownership transfer or a warning in the UI.
7. **Legal retention** (acceptance records, takedown notices) is still open, as already noted in SETTINGS.md.
8. **Worker limits**: 20 accounts per 5-minute run, each with several R2 list calls; confirm against the Worker plan's subrequest limits.
9. ZIP import parser reviewed read-only: bomb limits (declared total, per-entry output cap, CRC, ratio in `plan.ts`) look sound; no change.
