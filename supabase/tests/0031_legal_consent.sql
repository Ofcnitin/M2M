-- Regression for 0031 (legal consent). NOT YET EXECUTED: written without a local Postgres. Run via `npm run test:db`.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003101','c1@t', jsonb_build_object('username','c31a','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003102','c2@t', jsonb_build_object('username','c31b','date_of_birth','1990-01-01'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003101","role":"authenticated"}', true);

-- a new user has all three general documents pending
select pg_temp.ok((select count(*) from my_pending_policies()) = 3, 'three general documents pending for a new user');
-- stale / invented versions cannot be recorded
select pg_temp.ok(pg_temp.raises($q$select accept_policies('[{"kind":"terms","version":"2020-01-01"}]')$q$), 'stale version rejected');
select pg_temp.ok(pg_temp.raises($q$select accept_policies('[{"kind":"nope","version":"2026-12-14.1"}]')$q$), 'unknown kind rejected');
select pg_temp.ok(pg_temp.raises($q$select accept_policies('[]')$q$), 'empty list rejected');
select pg_temp.ok(not exists (select 1 from policy_acceptances), 'nothing recorded by rejected calls');

select accept_policies('[{"kind":"terms","version":"2026-12-14.1"},{"kind":"privacy","version":"2026-12-14.1"},{"kind":"guidelines","version":"2026-12-14.1"}]');
select pg_temp.ok((select count(*) from my_pending_policies()) = 0, 'nothing pending after accepting');
select pg_temp.ok((select count(*) from policy_acceptances) = 3, 'three rows recorded');
-- idempotent
select accept_policies('[{"kind":"terms","version":"2026-12-14.1"}]');
select pg_temp.ok((select count(*) from policy_acceptances) = 3, 'repeat acceptance does not duplicate');

-- clients cannot write or alter the evidence directly
select pg_temp.ok(pg_temp.raises($q$insert into policy_acceptances (user_id,kind,version) values ('00000000-0000-0000-0000-000000003101','terms','2026-12-14.1')$q$), 'no direct insert');
select pg_temp.ok(pg_temp.raises($q$update policy_acceptances set accepted_at = now()$q$), 'no update');
select pg_temp.ok(pg_temp.raises($q$delete from policy_acceptances$q$), 'no delete');

-- another user's acceptances are invisible and unaffected
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003102","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from policy_acceptances) = 0, 'cannot read another user''s acceptances');
select pg_temp.ok((select count(*) from my_pending_policies()) = 3, 'other user still pending');

-- anonymous callers get nothing
reset role; set local role anon;
select pg_temp.ok(pg_temp.raises($q$select * from my_pending_policies()$q$), 'anon cannot call my_pending_policies');
rollback;
