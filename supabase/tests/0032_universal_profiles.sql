-- Regression for 0032 (universal profiles). NOT YET EXECUTED: written without a local Postgres. Run via `npm run test:db`.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

create or replace function pg_temp.priv(q text) returns text language plpgsql security definer as $$ declare r text; begin execute q into r; return r; end $$;  -- reads columns clients may not select
insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003201','p1@t', jsonb_build_object('username','reader_one','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003202','p2@t', jsonb_build_object('username','creator_two','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003203','p3@t', jsonb_build_object('username','admin','date_of_birth','1990-01-01')),   -- reserved at signup
  ('00000000-0000-0000-0000-000000003204','p4@t', jsonb_build_object('username','creat0r_tw0','date_of_birth','1990-01-01')); -- look-alike of creator_two
update profiles set role = 'creator' where id = '00000000-0000-0000-0000-000000003202';
insert into creator_profiles (user_id, creator_slug, terms_accepted_at, terms_version) values ('00000000-0000-0000-0000-000000003202','creator-two', now(), 'v1');

-- signup never fails but never yields a reserved / look-alike name
select pg_temp.ok((select username from profiles where id = '00000000-0000-0000-0000-000000003203') <> 'admin', 'reserved username replaced at signup');
select pg_temp.ok((select username from profiles where id = '00000000-0000-0000-0000-000000003204') <> 'creat0r_tw0', 'look-alike username replaced at signup');

insert into policy_acceptances (user_id, kind, version)
  select p.id, k.kind, current_policy_version(k.kind)
  from profiles p cross join unnest(array['terms','privacy','guidelines']) as k(kind)
  on conflict (user_id, kind, version) do nothing;set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}', true);

-- availability
select pg_temp.ok(username_availability('fresh_name') = 'available', 'fresh name available');
select pg_temp.ok(username_availability('creator_two') = 'taken', 'duplicate is taken');
select pg_temp.ok(username_availability('creat0r_two') = 'similar', 'look-alike is similar');
select pg_temp.ok(username_availability('admin') = 'reserved', 'reserved');
select pg_temp.ok(username_availability('adm1n') = 'reserved', 'look-alike of reserved');
select pg_temp.ok(username_availability('ab') = 'invalid' and username_availability('bad name') = 'invalid' and username_availability('_x_y') = 'invalid', 'invalid syntax');
select pg_temp.ok(username_availability('reader_one', '00000000-0000-0000-0000-000000003201') = 'available', 'own name stays available');

-- username change: allowed once, then cooldown; duplicate / reserved rejected
select pg_temp.ok(pg_temp.raises($q$update profiles set username = 'creator_two' where id = '00000000-0000-0000-0000-000000003201'$q$), 'duplicate username rejected');
select pg_temp.ok(pg_temp.raises($q$update profiles set username = 'support' where id = '00000000-0000-0000-0000-000000003201'$q$), 'reserved username rejected');
update profiles set username = 'reader_uno' where id = '00000000-0000-0000-0000-000000003201';
select pg_temp.ok((select username from profiles where id = '00000000-0000-0000-0000-000000003201') = 'reader_uno', 'username changed');
select pg_temp.ok(pg_temp.raises($q$update profiles set username = 'reader_dos' where id = '00000000-0000-0000-0000-000000003201'$q$), '30-day cooldown enforced');
select pg_temp.ok((select count(*) from username_history) = 0, 'clients see no username_history rows (RLS, no policy)');

-- own edits OK; counters, cooldown stamp and foreign keys are pinned
update profiles set headline = 'Hello', profile_visibility = 'members' where id = '00000000-0000-0000-0000-000000003201';
update profiles set follower_count = 999, following_count = 999, username_changed_at = null where id = '00000000-0000-0000-0000-000000003201';
select pg_temp.ok(pg_temp.priv($q$select follower_count::text from profiles where id = '00000000-0000-0000-0000-000000003201'$q$)::int = 0, 'client cannot forge follower_count');
select pg_temp.ok(pg_temp.priv($q$select username_changed_at::text from profiles where id = '00000000-0000-0000-0000-000000003201'$q$) is not null, 'client cannot reset cooldown');
select pg_temp.ok(pg_temp.raises($q$update profiles set avatar_url = 'avatars/00000000-0000-0000-0000-000000003202/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png' where id = '00000000-0000-0000-0000-000000003201'$q$), 'avatar key of another user rejected');
select pg_temp.ok(pg_temp.raises($q$update profiles set banner_url = 'https://evil.example/x.png' where id = '00000000-0000-0000-0000-000000003201'$q$), 'external banner URL rejected');
update profiles set avatar_url = 'avatars/00000000-0000-0000-0000-000000003201/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png' where id = '00000000-0000-0000-0000-000000003201';
select pg_temp.ok((select avatar_url from profiles where id = '00000000-0000-0000-0000-000000003201') is not null, 'own avatar key accepted');

-- cannot modify another user's profile or verification
update profiles set display_name = 'HACKED' where id = '00000000-0000-0000-0000-000000003202';
select pg_temp.ok((select display_name from profiles where id = '00000000-0000-0000-0000-000000003202') <> 'HACKED', 'cannot edit another profile (RLS)');
select pg_temp.ok(pg_temp.raises($q$update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003201'$q$), 'cannot self-promote');

-- creator verification is staff-only
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003202","role":"authenticated"}', true);
update creator_profiles set verified_at = now(), verified_by = user_id where user_id = '00000000-0000-0000-0000-000000003202';
select pg_temp.ok(pg_temp.priv($q$select verified_at::text from creator_profiles where user_id = '00000000-0000-0000-0000-000000003202'$q$) is null, 'creator cannot self-verify');

-- follow / unfollow, duplicates, counts
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}', true);
select follow_user('00000000-0000-0000-0000-000000003202');
select follow_user('00000000-0000-0000-0000-000000003202');   -- duplicate is a no-op
select pg_temp.ok(pg_temp.priv($q$select follower_count::text from profiles where id = '00000000-0000-0000-0000-000000003202'$q$)::int = 1, 'one follower after duplicate follow');
select pg_temp.ok(pg_temp.priv($q$select following_count::text from profiles where id = '00000000-0000-0000-0000-000000003201'$q$)::int = 1, 'following_count = 1');
select pg_temp.ok(pg_temp.raises($q$select follow_user('00000000-0000-0000-0000-000000003201')$q$), 'cannot follow yourself');
select pg_temp.ok((select count(*) from list_profile_follows('creator_two','followers')) = 1, 'follower list has 1 row');
select unfollow_user('00000000-0000-0000-0000-000000003202');
select unfollow_user('00000000-0000-0000-0000-000000003202');
select pg_temp.ok(pg_temp.priv($q$select follower_count::text from profiles where id = '00000000-0000-0000-0000-000000003202'$q$)::int = 0, 'back to zero, never negative');

-- privacy: members-only hides from anon; private hides from members; reading data stays private by default
select (get_public_profile('reader_uno')->>'visibility') is not null;
reset role; set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok((get_public_profile('reader_uno')->>'restricted')::boolean, 'members-only profile restricted for anon');
select pg_temp.ok(get_public_profile('creator_two')->>'display_name' is not null, 'public creator profile visible to anon');
select pg_temp.ok((get_public_profile('creator_two')->'creator'->>'verified')::boolean = false, 'creator shows unverified');
select pg_temp.ok(get_public_profile('does_not_exist') is null, 'unknown username -> null');
select pg_temp.ok(get_profile_collections('creator_two') ->> 'activity' is null, 'reading activity not exposed by default');
select pg_temp.ok(pg_temp.raises($q$select follow_user('00000000-0000-0000-0000-000000003202')$q$), 'anon cannot follow');
select pg_temp.ok(pg_temp.raises($q$select username_availability('x_y_z')$q$), 'anon cannot probe availability');

-- admin accounts are never public profiles
reset role;
select pg_temp.ok(exists (select 1 from username_history where user_id='00000000-0000-0000-0000-000000003201' and old_username='reader_one'), 'username history recorded');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003202';
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(get_public_profile('creator_two') is null, 'admin profile is not public');
rollback;
