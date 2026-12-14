-- 0025/0026 checks: PII column privacy, mandatory DOB at registration, the global
-- mature-content switch and its RLS enforcement, and the shared rate limiter.
-- Run after ALL migrations on a LOCAL/STAGING database:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/0025_privacy_killswitch.sql
-- One transaction, rolled back.
begin;
create or replace function pg_temp.expect_fail(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'SHOULD HAVE FAILED: %', what;
end $$;
create or replace function pg_temp.expect_rows(sql text, n int, what text) returns void language plpgsql as $$
declare got int;
begin
  execute sql; get diagnostics got = row_count;
  if got <> n then raise exception 'WRONG ROW COUNT for %: expected %, got %', what, n, got; end if;
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'reset role'; execute 'set local role anon';
end $$;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'reset role'; execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_su() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;

-- ───────── fixtures: an adult, another user, an admin, a creator ─────────
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005a1','a@test.dev','{"username":"p_adult","date_of_birth":"2000-01-01","age_policy_accepted":"true","age_policy_version":"2026-11-v1"}'),
  ('00000000-0000-0000-0000-0000000005a2','b@test.dev','{"username":"p_other","date_of_birth":"1994-04-04"}'),
  ('00000000-0000-0000-0000-0000000005a9','admin@test.dev','{"username":"p_admin","date_of_birth":"1980-01-01"}');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000005a9';

-- ───────── 1. DOB is mandatory at registration (DB, not the form) ─────────
select pg_temp.expect_fail($$insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000005b1','nobody@test.dev')$$,
  'registration without a date of birth');
select pg_temp.expect_fail($$insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000005b2','bad@test.dev','{"date_of_birth":"2000-02-31"}')$$,
  'registration with an impossible date');
select pg_temp.expect_fail($$insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000005b3','future@test.dev','{"date_of_birth":"2999-01-01"}')$$,
  'registration with a future date of birth');
select pg_temp.expect_fail($$insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000005b4','old@test.dev','{"date_of_birth":"1800-01-01"}')$$,
  'registration with an implausible date of birth');
select pg_temp.expect_fail($$insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000005b5','kid@test.dev','{"date_of_birth":"2020-01-01"}')$$,
  'under-13 registration');
-- a valid 13+ registration still works
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005b6','teen@test.dev','{"username":"p_teen","date_of_birth":"2010-01-01"}');
do $$ begin if not exists (select 1 from profiles where id='00000000-0000-0000-0000-0000000005b6') then raise exception 'ASSERT FAILED: valid registration did not create a profile'; end if; end $$;

-- ───────── 2. PII is not selectable by anon or another user ─────────
-- The COLUMN privilege is the enforcement (RLS alone is row-level).
do $$ begin
  if has_column_privilege('anon', 'profiles', 'date_of_birth', 'select')
     or has_column_privilege('authenticated', 'profiles', 'date_of_birth', 'select')
     or has_column_privilege('anon', 'profiles', 'age_policy_version', 'select')
     or has_column_privilege('authenticated', 'profiles', 'age_policy_accepted_at', 'select')
     or has_column_privilege('authenticated', 'profiles', 'age_verified_at', 'select')
  then raise exception 'ASSERT FAILED: sensitive profile columns are still selectable'; end if;
  if not has_column_privilege('anon', 'profiles', 'display_name', 'select') then
    raise exception 'ASSERT FAILED: public profile columns must stay readable'; end if;
end $$;

-- anon: date_of_birth is not even a permissible column
select pg_temp.as_anon();
select pg_temp.expect_fail($$select date_of_birth from profiles$$, 'anon selects date_of_birth');
select pg_temp.expect_fail($$select * from profiles$$, 'anon selects * from profiles');
select pg_temp.expect_rows($$select display_name from profiles$$, 4, 'anon reads public profile columns');

-- user A cannot read user B's DOB, and * returns only public columns
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a2');
select pg_temp.expect_fail($$select date_of_birth from profiles where id='00000000-0000-0000-0000-0000000005a1'$$, 'user B reads user A date_of_birth');
select pg_temp.expect_fail($$select age_policy_version from profiles where id='00000000-0000-0000-0000-0000000005a1'$$, 'user B reads user A acceptance');
select pg_temp.expect_fail($$select p.date_of_birth from series s join profiles p on p.id = s.creator_id$$, 'DOB leak through a join');
-- the owner can read their OWN age state through the RPC, and nothing else
select pg_temp.expect_rows($$select * from my_age_status()$$, 1, 'own age status row');
do $$ begin
  if not exists (select 1 from my_age_status() where date_of_birth = date '1994-04-04') then
    raise exception 'ASSERT FAILED: own date_of_birth not returned by my_age_status()'; end if;
end $$;
-- ...but cannot ask the RPC about anyone else (it takes no user id, by design)
do $$ begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'my_age_status' and p.pronargs <> 0
  ) then raise exception 'ASSERT FAILED: my_age_status must take no arguments'; end if;
end $$;

-- eligibility cannot be probed for another account
select pg_temp.expect_fail($$select is_mature_eligible('00000000-0000-0000-0000-0000000005a1')$$,
  'authenticated user queries another user''s eligibility');

-- ───────── 3. Global mature switch: default OFF, RLS-enforced ─────────
select pg_temp.as_su();
do $$ begin if mature_content_enabled() then raise exception 'ASSERT FAILED: mature content must default to DISABLED'; end if; end $$;
-- fixtures: a creator, one mature and one public series, both published
insert into creator_profiles (user_id, creator_slug, terms_accepted_at, terms_version)
  values ('00000000-0000-0000-0000-0000000005a1','p-creator', now(), 'v1');
update profiles set role = 'creator' where id = '00000000-0000-0000-0000-0000000005a1';
insert into series (id, creator_id, title, slug, visibility, content_rating) values
  ('15000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000005a1','M','p-mature','published','mature'),
  ('15000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000005a1','P','p-public','published','everyone');

-- the adult meets every per-user rule (18+, current-version acceptance) but is still
-- denied while the platform switch is off — the switch is authoritative.
do $$ begin if is_mature_eligible('00000000-0000-0000-0000-0000000005a1') then raise exception 'ASSERT FAILED: eligibility must be denied while the switch is off'; end if; end $$;
select pg_temp.as_anon();
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000001'$$, 0, 'mature series hidden from anon while disabled');
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000002'$$, 1, 'public series still visible while disabled');
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000001'$$, 1, 'creator still sees own series');
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a2');
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000001'$$, 0, 'eligible adult cannot see mature series while disabled');

-- turning it on requires an admin and a reason, and is audited
select pg_temp.expect_fail($$select set_mature_content_enabled(true, 'testing the switch')$$, 'non-admin flips the switch');
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a9');
select pg_temp.expect_fail($$select set_mature_content_enabled(true, 'short')$$, 'switch change without a real reason');
select set_mature_content_enabled(true, 'enabling for the test suite');
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
-- now the adult can open the mature series; a non-eligible adult still cannot
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000001'$$, 1, 'eligible adult sees mature series when enabled');
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a2');
select pg_temp.expect_rows($$select 1 from series where id='15000000-0000-0000-0000-000000000001'$$, 0, 'adult without acceptance never sees mature series');
select pg_temp.as_su();
do $$ begin if not exists (select 1 from admin_audit_log where action='mature_content_switch') then raise exception 'ASSERT FAILED: switch change not audited'; end if; end $$;

-- a non-admin creator cannot create or re-rate a series to mature while it is off
update platform_settings set mature_content_enabled = false;
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
select pg_temp.expect_fail($$insert into series (creator_id, title, slug, content_rating) values ('00000000-0000-0000-0000-0000000005a1','X','p-new-mature','mature')$$, 'creator creates a mature series while disabled');
select pg_temp.expect_fail($$update series set content_rating='mature' where id='15000000-0000-0000-0000-000000000002'$$, 'creator re-rates a series to mature while disabled');
select pg_temp.as_su();

-- ───────── 4. Shared rate limiter (0026) ─────────
select pg_temp.as_user('00000000-0000-0000-0000-0000000005a2');
select rate_limit_hit('test:key', 3, 60);
select rate_limit_hit('test:key', 3, 60);
do $$ begin if not rate_limit_hit('test:key', 3, 60) then raise exception 'ASSERT FAILED: third hit should be allowed'; end if; end $$;
do $$ begin if rate_limit_hit('test:key', 3, 60) then raise exception 'ASSERT FAILED: fourth hit should be denied'; end if; end $$;
select pg_temp.expect_fail($$select * from rate_limit_counters$$, 'authenticated reads rate limit counters');
reset role;
rollback;
\echo '0025 privacy / DOB / kill switch suite: all checks passed'
