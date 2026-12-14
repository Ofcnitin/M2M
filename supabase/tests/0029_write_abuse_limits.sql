begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002901','ab@t','{"username":"ab29","date_of_birth":"1990-01-01"}');
insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002902','cr@t','{"username":"cr29","date_of_birth":"1990-01-01"}');
update profiles set role='creator' where id='00000000-0000-0000-0000-000000002902';
insert into series (id, creator_id, title, slug, visibility, content_rating) values ('10000000-0000-0000-0000-000000002901','00000000-0000-0000-0000-000000002902','S29','s29','published','everyone');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000002901","role":"authenticated"}',true);
insert into policy_acceptances (user_id, kind, version)
  select p.id, k.kind, current_policy_version(k.kind)
  from profiles p cross join unnest(array['terms','privacy','guidelines']) as k(kind)
  on conflict (user_id, kind, version) do nothing;set local role authenticated;
do $$ begin for i in 1..20 loop insert into comments (user_id, series_id, content) values ('00000000-0000-0000-0000-000000002901','10000000-0000-0000-0000-000000002901','c'||i); end loop; end $$;
select pg_temp.ok(pg_temp.raises($q$insert into comments (user_id, series_id, content) values ('00000000-0000-0000-0000-000000002901','10000000-0000-0000-0000-000000002901','one too many')$q$), '21st comment in 10 min rejected');
insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-000000002901','series','10000000-0000-0000-0000-000000002901','spam');
select pg_temp.ok(pg_temp.raises($q$insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-000000002901','series','10000000-0000-0000-0000-000000002901','spam')$q$), 'identical (target, reason) report within a day rejected (0030)');
insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-000000002901','series','10000000-0000-0000-0000-000000002901','copyright'); -- different reason is allowed (0030)
select pg_temp.ok(pg_temp.raises($q$insert into reports (reporter_id, target_type, target_id, reason) values ('00000000-0000-0000-0000-000000002901','series','10000000-0000-0000-0000-000000002901',repeat('x',201))$q$), 'oversized reason rejected');
reset role;
rollback;
