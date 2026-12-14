-- Regression for 0027: caller-scoped rate-limit keys. Needs the DB harness (npm run test:db:embedded).
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000002701','rl1@t','{"username":"rl1","date_of_birth":"1990-01-01"}'),
 ('00000000-0000-0000-0000-000000002702','rl2@t','{"username":"rl2","date_of_birth":"1990-01-01"}');
-- user 1 exhausts a limit of 2
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.ok(rate_limit_hit('k',2,60), 'hit 1 allowed');
select pg_temp.ok(rate_limit_hit('k',2,60), 'hit 2 allowed');
select pg_temp.ok(not rate_limit_hit('k',2,60), 'hit 3 denied');
-- user 1 trying to spend user 2's key does not touch user 2
select rate_limit_hit('00000000-0000-0000-0000-000000002702:k',1,60);
reset role;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000002702","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.ok(rate_limit_hit('k',2,60), 'user 2 budget unaffected by user 1');
reset role;
-- anon is refused
set local role anon;
select pg_temp.ok(pg_temp.raises($$select rate_limit_hit('k',1,60)$$), 'anon cannot call');
reset role;
rollback;
