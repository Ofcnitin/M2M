-- Regression for 0037 (RPC exposure hardening). Run via `npm run test:db`.
-- NOT YET EXECUTED by the author (written without a Postgres). One transaction, rolled back.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

-- (3) trigger-only SECURITY DEFINER functions are not callable RPCs for anon / authenticated
do $$ declare s text; r regprocedure; begin
  foreach s in array array['handle_new_user()','admin_users_sync_profile()','profiles_role_to_admin_users()','audit_series()','audit_chapters()','audit_profiles()','audit_comments()',
    'notify_chapter_published()','notify_comment()','notify_follow()','notify_series_removed()','bump_view_count()','ratings_changed()','follows_count_sync()',
    'enforce_comment_rate()','enforce_report_rate()','enforce_follow_rate()','enforce_favourite_cap()','cleanup_on_asset_change()','cleanup_on_series_change()'] loop
    r := to_regprocedure(s);
    if r is null then raise exception 'ASSERT FAILED: function % does not exist', s; end if;
    if has_function_privilege('authenticated', r, 'execute') then raise exception 'ASSERT FAILED: authenticated can execute %', s; end if;
    if has_function_privilege('anon', r, 'execute') then raise exception 'ASSERT FAILED: anon can execute %', s; end if;
  end loop;
end $$;

-- (4) search_path is pinned on the functions the advisor flagged
do $$ declare s text; r regprocedure; begin
  foreach s in array array['popular_tags(int,boolean)','creator_analytics(int)','series_before_write()','series_guard()','chapters_guard()','admin_audit_immutable()','profiles_guard()',
    'series_sec007_guard()','series_mature_guard()','policy_acceptances_immutable()','username_skeleton(text)','admin_role_perms(text)','admin_aal2()','user_preferences_touch()'] loop
    r := to_regprocedure(s);
    if r is null then raise exception 'ASSERT FAILED: function % does not exist', s; end if;
    if not exists (select 1 from pg_proc p where p.oid = r and p.proconfig is not null and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')) then
      raise exception 'ASSERT FAILED: search_path not pinned on %', s; end if;
  end loop;
end $$;

-- (1) purge_support_ai is service-role only
select pg_temp.ok(not has_function_privilege('authenticated', 'purge_support_ai(int)', 'execute'), 'authenticated cannot purge AI support data');
select pg_temp.ok(not has_function_privilege('anon', 'purge_support_ai(int)', 'execute'), 'anon cannot purge AI support data');
select pg_temp.ok(has_function_privilege('service_role', 'purge_support_ai(int)', 'execute'), 'service_role can purge');

-- (2) assert_series_media_private answers only for owner, staff (aal2) or service role
insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003701','o@t', jsonb_build_object('username','rpc_owner','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003702','x@t', jsonb_build_object('username','rpc_other','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003703','s@t', jsonb_build_object('username','rpc_staff','date_of_birth','1990-01-01'));
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003703';
insert into creator_profiles (user_id, creator_slug, terms_accepted_at, terms_version) values ('00000000-0000-0000-0000-000000003701','rpc-owner', now(), 'v1');
update profiles set role = 'creator' where id = '00000000-0000-0000-0000-000000003701';
insert into series (id, creator_id, title, slug, visibility, content_rating, cover_url) values
  ('10000000-0000-0000-0000-000000003701','00000000-0000-0000-0000-000000003701','M','rpc-mature','published','mature','10000000-0000-0000-0000-000000003701/cover/plain.jpg');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003702","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from assert_series_media_private('10000000-0000-0000-0000-000000003701')) = 0, 'unrelated signed-in user gets no storage keys');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003701","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from assert_series_media_private('10000000-0000-0000-0000-000000003701')) >= 1, 'owner sees the violation (plain cover on a mature series)');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003703","role":"authenticated","aal":"aal2"}', true);
select pg_temp.ok((select count(*) from assert_series_media_private('10000000-0000-0000-0000-000000003701')) >= 1, 'staff (aal2) sees it');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003703","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from assert_series_media_private('10000000-0000-0000-0000-000000003701')) = 0, 'staff without aal2 gets nothing');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.ok((select count(*) from assert_series_media_private('10000000-0000-0000-0000-000000003701')) >= 1, 'service role sees it');
reset role;
set local role anon;
select pg_temp.ok(pg_temp.raises($q$select * from assert_series_media_private('10000000-0000-0000-0000-000000003701')$q$), 'anon cannot call it');
reset role;
rollback;
