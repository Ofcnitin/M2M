-- 0039: accent colour + app-name style columns on user_preferences.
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
  ('00000000-0000-0000-0000-000000003901','ap1@t','{"username":"appear_one","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003902','ap2@t','{"username":"appear_two","date_of_birth":"1990-01-01"}');

select pg_temp.as_user('00000000-0000-0000-0000-000000003901');
-- a row without the new values keeps the defaults: default blue, plain text
insert into user_preferences (user_id) values ('00000000-0000-0000-0000-000000003901');
select pg_temp.ok((select accent is null and brand_font is null from user_preferences), 'defaults are NULL (default blue, plain text)');
-- valid values
update user_preferences set accent = '#e5534b', brand_font = '3';
select pg_temp.ok((select accent = '#e5534b' and brand_font = '3' from user_preferences), 'valid accent and style stored');
update user_preferences set accent = null, brand_font = null;
select pg_temp.ok((select accent is null and brand_font is null from user_preferences), 'can be cleared back to defaults');
-- invalid accents are rejected by the database, not only the form
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = 'red'$q$), 'colour names rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = '#12345'$q$), '5 digits rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = '#1234567'$q$), '7 digits rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = '#GGGGGG'$q$), 'non-hex rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = '#ABCDEF'$q$), 'uppercase rejected (clients send lowercase)');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = 'abcdef'$q$), 'missing # rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = '#fff; background:url(x)'$q$), 'css injection attempt rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set accent = ''$q$), 'empty string rejected (use NULL)');
-- invalid styles
select pg_temp.ok(pg_temp.raises($q$update user_preferences set brand_font = '0'$q$), 'style 0 rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set brand_font = '7'$q$), 'unknown style rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set brand_font = 'Comic Sans'$q$), 'font names rejected');
select pg_temp.ok(pg_temp.raises($q$update user_preferences set brand_font = ''$q$), 'empty style rejected (use NULL)');
-- a failed update changed nothing
select pg_temp.ok((select accent is null and brand_font is null from user_preferences), 'rejected updates leave the row unchanged');
update user_preferences set accent = '#2fb5b0', brand_font = '6';

-- privacy: another user cannot read or change this row
select pg_temp.as_user('00000000-0000-0000-0000-000000003902');
select pg_temp.ok((select count(*) from user_preferences) = 0, 'other user sees no preferences');
update user_preferences set accent = '#000000';
reset role;
select pg_temp.ok((select accent from user_preferences where user_id = '00000000-0000-0000-0000-000000003901') = '#2fb5b0', 'other user could not change it');
-- no direct write of someone else's row, even by insert
select pg_temp.as_user('00000000-0000-0000-0000-000000003902');
select pg_temp.ok(pg_temp.raises($q$insert into user_preferences (user_id, accent) values ('00000000-0000-0000-0000-000000003901', '#000000')$q$), 'cannot insert into another user''s row');
-- anonymous visitors have no access at all
reset role; set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(pg_temp.raises($q$select accent from user_preferences$q$), 'anon cannot read');
rollback;
