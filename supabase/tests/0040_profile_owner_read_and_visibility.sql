-- 0040: owner-only profile read + profile content no longer directly readable.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  execute 'reset role';
  insert into policy_acceptances (user_id, kind, version)
    select uid, k.kind, current_policy_version(k.kind) from unnest(array['terms','privacy','guidelines']) as k(kind)
    on conflict (user_id, kind, version) do nothing;
  execute 'set local role authenticated';
end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000004001','pv1@t','{"username":"priv_owner","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000004002','pv2@t','{"username":"other_viewer","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000004003','pv3@t','{"username":"open_owner","date_of_birth":"1990-01-01"}');

-- owner fills in profile content and makes the profile private (as the app does: table-level UPDATE)
select pg_temp.as_user('00000000-0000-0000-0000-000000004001');
update profiles set biography = 'secret bio', headline = 'secret headline', location = 'secret place', profile_visibility = 'private', show_reading_activity = true, show_following = false, show_mature_content = true;
select pg_temp.as_user('00000000-0000-0000-0000-000000004003');
update profiles set biography = 'open bio', headline = 'open headline', profile_visibility = 'public';

-- (1) the owner can read their own settings through the function, exactly the fields the page needs
select pg_temp.as_user('00000000-0000-0000-0000-000000004001');
select pg_temp.ok((my_profile_settings()->>'biography') = 'secret bio' and (my_profile_settings()->>'headline') = 'secret headline' and (my_profile_settings()->>'location') = 'secret place', 'owner reads own profile content');
select pg_temp.ok((my_profile_settings()->>'profile_visibility') = 'private' and (my_profile_settings()->>'show_reading_activity')::boolean and not (my_profile_settings()->>'show_following')::boolean, 'owner reads own privacy settings');
select pg_temp.ok((my_profile_settings()->>'show_mature_content')::boolean, 'owner reads own mature-content discovery preference through the RPC');
select pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(my_profile_settings()) k) = array['avatar_url','banner_url','biography','display_name','headline','location','profile_visibility','show_favourites','show_following','show_mature_content','show_reading_activity','show_reading_lists','username'], 'exactly the expected keys, nothing else (no date of birth, verification or policy columns)');
-- the page's old direct read is what failed: still unreadable, which is why the function exists
select pg_temp.ok(pg_temp.raises($q$select show_reading_activity from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'privacy flags are not directly readable');
select pg_temp.ok(pg_temp.raises($q$select show_mature_content from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'mature-content preference is not directly readable');

-- (2) nobody can read profile content straight from the table, including the owner and including identical-looking public profiles
select pg_temp.ok(pg_temp.raises($q$select biography from profiles$q$), 'owner: no direct biography');
select pg_temp.ok(pg_temp.raises($q$select headline from profiles$q$), 'owner: no direct headline');
select pg_temp.as_user('00000000-0000-0000-0000-000000004002');
select pg_temp.ok(pg_temp.raises($q$select biography from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct biography');
select pg_temp.ok(pg_temp.raises($q$select headline from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct headline');
select pg_temp.ok(pg_temp.raises($q$select location from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct location');
select pg_temp.ok(pg_temp.raises($q$select banner_url from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct banner');
select pg_temp.ok(pg_temp.raises($q$select profile_visibility from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct visibility flag');
select pg_temp.ok(pg_temp.raises($q$select follower_count from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct follower count');
select pg_temp.ok(pg_temp.raises($q$select following_count from profiles where id = '00000000-0000-0000-0000-000000004001'$q$), 'other member: no direct following count');
-- ...but the identity columns joined by comments and series cards still work
select pg_temp.ok((select count(*) from profiles where username in ('priv_owner','open_owner')) = 2, 'username stays readable');
select pg_temp.ok((select display_name is not null and created_at is not null from profiles where id = '00000000-0000-0000-0000-000000004001'), 'display name and created_at stay readable');
-- another member's function call returns THEIR row, never someone else's
select pg_temp.ok((my_profile_settings()->>'username') = 'other_viewer' and (my_profile_settings()->>'biography') is null, 'function only ever returns the caller''s own row');
-- the visibility rules still hold through the public function
select pg_temp.ok((get_public_profile('priv_owner')->>'restricted')::boolean and (get_public_profile('priv_owner')->>'headline') is null and (get_public_profile('priv_owner')->>'biography') is null, 'private profile: restricted, no content');
select pg_temp.ok((get_public_profile('open_owner')->>'biography') = 'open bio' and (get_public_profile('open_owner')->>'headline') = 'open headline', 'public profile content comes through the function');

-- anonymous visitors: no function, no content columns, identity columns fine
reset role; set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(pg_temp.raises($q$select my_profile_settings()$q$), 'anon cannot call my_profile_settings');
select pg_temp.ok(pg_temp.raises($q$select biography from profiles$q$), 'anon: no direct biography');
select pg_temp.ok(pg_temp.raises($q$select headline from profiles$q$), 'anon: no direct headline');
select pg_temp.ok(pg_temp.raises($q$select show_mature_content from profiles$q$), 'anon: no direct mature-content preference');
select pg_temp.ok(pg_temp.raises($q$select location from profiles$q$), 'anon: no direct location');
select pg_temp.ok(pg_temp.raises($q$select banner_url from profiles$q$), 'anon: no direct banner');
select pg_temp.ok(pg_temp.raises($q$select follower_count from profiles$q$), 'anon: no direct follower count');
select pg_temp.ok((select count(*) from profiles where username = 'open_owner') = 1, 'anon: username lookup still works');
select pg_temp.ok((get_public_profile('open_owner')->>'biography') = 'open bio', 'anon: public profile via the function');
select pg_temp.ok((get_public_profile('priv_owner')->>'restricted')::boolean, 'anon: private profile restricted via the function');
rollback;
