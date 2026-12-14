-- Regression for 0036. NOT YET EXECUTED: written without a local Postgres. Run via `npm run test:db`.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(uid uuid, sid uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2', 'session_id', sid)::text, true);
  execute 'reset role';
  insert into policy_acceptances (user_id, kind, version)
    select uid, k.kind, current_policy_version(k.kind) from unnest(array['terms','privacy','guidelines']) as k(kind)
    on conflict (user_id, kind, version) do nothing;
  execute 'set local role authenticated';
end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003601','a@t','{"username":"set_user_a","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003602','b@t','{"username":"set_user_b","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003603','s@t','{"username":"set_staff","date_of_birth":"1990-01-01"}');
select admin_provision('00000000-0000-0000-0000-000000003603','admin');
insert into auth.sessions (id, user_id, user_agent, ip) values
  ('00000000-0000-0000-0000-0000000036a1','00000000-0000-0000-0000-000000003601','Mozilla/5.0 Chrome/120','10.1.2.3'),
  ('00000000-0000-0000-0000-0000000036a2','00000000-0000-0000-0000-000000003601','Mozilla/5.0 Firefox/121','10.1.2.4'),
  ('00000000-0000-0000-0000-0000000036b1','00000000-0000-0000-0000-000000003602','Mozilla/5.0 Safari','10.9.9.9');

-- preferences: own row only, validated, server-stamped
select pg_temp.as_user('00000000-0000-0000-0000-000000003601');
insert into user_preferences (user_id, theme, reader) values ('00000000-0000-0000-0000-000000003601', 'dark', '{"width":"wide"}');
select pg_temp.ok((select theme from user_preferences) = 'dark', 'own preferences stored');
select pg_temp.ok(pg_temp.raises($q$insert into user_preferences (user_id, theme) values ('00000000-0000-0000-0000-000000003602','dark')$q$), 'cannot write another user''s preferences');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set theme = 'neon'$q$), 'invalid theme rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set reader = '[1]'$q$), 'reader must be an object');
select pg_temp.ok(pg_temp.raises(format($q$update user_preferences set reader = %L::jsonb$q$, json_build_object('x', repeat('a', 700))::text)), 'oversized reader blob rejected');
select pg_temp.as_user('00000000-0000-0000-0000-000000003602');
select pg_temp.ok((select count(*) from user_preferences) = 0, 'other user sees nothing');

-- sessions: list own, revoke own non-current, never others
select pg_temp.as_user('00000000-0000-0000-0000-000000003601', '00000000-0000-0000-0000-0000000036a1');
select pg_temp.ok((select count(*) from list_my_sessions()) = 2, 'lists only own sessions');
select pg_temp.ok((select is_current from list_my_sessions() where id = '00000000-0000-0000-0000-0000000036a1'), 'current session flagged');
select pg_temp.ok(pg_temp.raises($q$select revoke_my_session('00000000-0000-0000-0000-0000000036a1')$q$), 'cannot revoke the current session here');
select pg_temp.ok(not revoke_my_session('00000000-0000-0000-0000-0000000036b1'), 'cannot revoke another user''s session');
select pg_temp.ok(revoke_my_session('00000000-0000-0000-0000-0000000036a2'), 'revokes own other session');
select pg_temp.ok((select count(*) from list_my_sessions()) = 1, 'revoked session gone');

-- deletion request: pending hides the profile, never extends, can be cancelled
select pg_temp.as_user('00000000-0000-0000-0000-000000003601');
create temp table _d as select request_account_deletion() as at;
select pg_temp.ok((select at from _d) > now() + interval '13 days' and (select at from _d) < now() + interval '15 days', 'scheduled about 14 days out');
select pg_temp.ok(request_account_deletion() = (select at from _d), 'repeat request does not extend the date');
select pg_temp.ok((select count(*) from account_deletion_requests) = 1, 'owner can read own request');
select pg_temp.ok((get_public_profile('set_user_a')->>'username') is not null, 'owner still sees their own profile');
select pg_temp.as_user('00000000-0000-0000-0000-000000003602');
select pg_temp.ok((select count(*) from account_deletion_requests) = 0, 'others cannot see requests');
select pg_temp.ok(get_public_profile('set_user_a') is null or (get_public_profile('set_user_a')->>'restricted')::boolean, 'pending-deletion profile is hidden from others');
select pg_temp.ok(pg_temp.raises($q$select follow_user('00000000-0000-0000-0000-000000003601')$q$), 'cannot follow a pending-deletion account');
select pg_temp.ok(pg_temp.raises($q$select * from accounts_due_for_deletion()$q$), 'purge listing is service-role only');
select pg_temp.as_user('00000000-0000-0000-0000-000000003601');
select cancel_account_deletion();
select pg_temp.ok((select count(*) from account_deletion_requests) = 0, 'cancelled');
select pg_temp.as_user('00000000-0000-0000-0000-000000003602');
select pg_temp.ok((get_public_profile('set_user_a')->>'username') is not null, 'profile visible again after cancel');

-- staff cannot self-delete; due accounts are listed only for the service role and only once the date passed
select pg_temp.as_user('00000000-0000-0000-0000-000000003603');
select pg_temp.ok(pg_temp.raises($q$select request_account_deletion()$q$), 'staff cannot self-delete');
reset role;
insert into account_deletion_requests (user_id, scheduled_for) values ('00000000-0000-0000-0000-000000003601', now() - interval '1 minute'), ('00000000-0000-0000-0000-000000003602', now() + interval '3 days');
set local role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select pg_temp.ok((select count(*) from accounts_due_for_deletion()) = 1 and (select user_id from accounts_due_for_deletion()) = '00000000-0000-0000-0000-000000003601', 'only accounts past their date are due');
reset role;
-- the purge really removes everything owned by the account (what the worker's Auth-API delete triggers)
delete from auth.users where id = '00000000-0000-0000-0000-000000003601';
select pg_temp.ok(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-000000003601') and not exists (select 1 from user_preferences where user_id = '00000000-0000-0000-0000-000000003601'), 'deleting the auth user cascades profile and preferences');
rollback;
