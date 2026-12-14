-- 0037 — RPC exposure hardening (forward-only, idempotent). Found by applying 0001-0036 to a fresh Supabase project and running the
-- security advisor. Supabase grants EXECUTE on new public functions to anon/authenticated/service_role by default, so
-- `revoke ... from public, anon` leaves `authenticated` able to call a function through /rest/v1/rpc. Service-only functions must
-- revoke from authenticated explicitly.
--
-- (1) purge_support_ai(int) was callable by ANY signed-in user (0034 revoked only public, anon): it deletes every AI-support
--     conversation older than 7 days. Service role only from now on.
-- (2) assert_series_media_private(uuid) returned storage keys of any mature series to any signed-in user. It now answers only
--     for the series owner, staff, or the service role (the migration script).
-- (3) Trigger-only SECURITY DEFINER functions no longer show up as callable RPCs (a trigger fires without EXECUTE privilege).
-- (4) A pinned search_path on the functions the advisor flagged as mutable.

revoke execute on function purge_support_ai(int) from public, anon, authenticated;
grant execute on function purge_support_ai(int) to service_role;

create or replace function assert_series_media_private(p_series_id uuid)
returns table (asset_kind text, asset_id uuid, storage_key text)
language sql stable security definer set search_path = public as $$
  select 'chapter_asset'::text, a.id, a.storage_key
  from series s
  join chapters c on c.series_id = s.id
  join chapter_assets a on a.chapter_id = c.id
  where s.id = p_series_id and s.content_rating = 'mature'
    and (coalesce(auth.role(), '') = 'service_role' or is_staff() or owns_series(p_series_id))
    and (a.storage_key is null or a.storage_key = '' or a.storage_key not like 'restricted/%')
  union all
  select 'cover'::text, s.id, s.cover_url
  from series s
  where s.id = p_series_id and s.content_rating = 'mature'
    and (coalesce(auth.role(), '') = 'service_role' or is_staff() or owns_series(p_series_id))
    and s.cover_url is not null
    and (s.cover_url like 'http%' or s.cover_url not like 'restricted/%')
  union all
  select 'banner'::text, s.id, s.banner_url
  from series s
  where s.id = p_series_id and s.content_rating = 'mature'
    and (coalesce(auth.role(), '') = 'service_role' or is_staff() or owns_series(p_series_id))
    and s.banner_url is not null
    and (s.banner_url like 'http%' or s.banner_url not like 'restricted/%')
$$;
revoke execute on function assert_series_media_private(uuid) from public, anon;
grant execute on function assert_series_media_private(uuid) to authenticated, service_role;

revoke execute on function handle_new_user(), admin_users_sync_profile(), profiles_role_to_admin_users(), audit_series(), audit_chapters(), audit_profiles(), audit_comments(),
  notify_chapter_published(), notify_comment(), notify_follow(), notify_series_removed(), bump_view_count(), ratings_changed(), follows_count_sync(),
  enforce_comment_rate(), enforce_report_rate(), enforce_follow_rate(), enforce_favourite_cap(), cleanup_on_asset_change(), cleanup_on_series_change()
  from public, anon, authenticated;

alter function popular_tags(int, boolean) set search_path = public;
alter function creator_analytics(int) set search_path = public;
alter function series_before_write() set search_path = public;
alter function series_guard() set search_path = public;
alter function chapters_guard() set search_path = public;
alter function admin_audit_immutable() set search_path = public;
alter function profiles_guard() set search_path = public;
alter function series_sec007_guard() set search_path = public;
alter function series_mature_guard() set search_path = public;
alter function policy_acceptances_immutable() set search_path = public;
alter function username_skeleton(text) set search_path = public;
alter function admin_role_perms(text) set search_path = public;
alter function admin_aal2() set search_path = public;
alter function user_preferences_touch() set search_path = public;
