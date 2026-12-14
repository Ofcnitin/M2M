-- Regression for 0028 (strict DOB format; acceptance only for the active policy version).
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
select pg_temp.ok(pg_temp.raises($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002801','r1@t','{"username":"r28a"}')$q$), 'missing DOB rejected');
select pg_temp.ok(pg_temp.raises($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002802','r2@t','{"username":"r28b","date_of_birth":"2024-02-31"}')$q$), 'impossible date rejected');
select pg_temp.ok(pg_temp.raises($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002803','r3@t','{"username":"r28c","date_of_birth":"infinity"}')$q$), 'infinity rejected');
select pg_temp.ok(pg_temp.raises($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002804','r4@t','{"username":"r28d","date_of_birth":"epoch"}')$q$), 'free-form literal rejected');
select pg_temp.ok(pg_temp.raises($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002805','r5@t','{"username":"r28e","date_of_birth":"01/01/2000"}')$q$), 'non-ISO format rejected');
select pg_temp.ok(pg_temp.raises(format($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002806','r6@t','{"username":"r28f","date_of_birth":"%s"}')$q$, (current_date + 1)::text)), 'future rejected');
select pg_temp.ok(pg_temp.raises(format($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002807','r7@t','{"username":"r28g","date_of_birth":"%s"}')$q$, (current_date - interval '13 years' + interval '1 day')::date::text)), 'one day under 13 rejected');
select pg_temp.ok(pg_temp.raises(format($q$insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002808','r8@t','{"username":"r28h","date_of_birth":"%s"}')$q$, (current_date - interval '120 years')::date::text)), '120 years rejected');
-- exactly 13 accepted; forged policy version gets NO acceptance; adult_confirmed metadata ignored
insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-000000002809','r9@t', jsonb_build_object('username','r28i','date_of_birth',(current_date - interval '13 years')::date::text));
insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-00000000280a','ra@t', jsonb_build_object('username','r28j','date_of_birth','1990-01-01','age_policy_accepted','true','age_policy_version','forged-v999','adult_confirmed','true'));
select pg_temp.ok(not exists (select 1 from age_policy_acceptances where user_id='00000000-0000-0000-0000-00000000280a'), 'forged version not recorded');
select pg_temp.ok((select adult_confirmed_at from profiles where id='00000000-0000-0000-0000-00000000280a') is null, 'adult_confirmed metadata ignored');
insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-00000000280b','rb@t', jsonb_build_object('username','r28k','date_of_birth','1990-01-01','age_policy_accepted','true','age_policy_version',(select active_age_policy_version())));
select pg_temp.ok(exists (select 1 from age_policy_acceptances where user_id='00000000-0000-0000-0000-00000000280b'), 'current version recorded');
rollback;
