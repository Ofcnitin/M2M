-- 0043: current legal consent is enforced for direct authenticated database writes.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000004301','c43a@t', jsonb_build_object('username','c43a','date_of_birth','1990-01-01'));
insert into series (creator_id,title,slug) values ('00000000-0000-0000-0000-000000004301','Consent fixture','consent-fixture');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}', true);
select pg_temp.ok(pg_temp.raises($q$insert into library (user_id,series_id) select auth.uid(), id from series where slug='consent-fixture'$q$), 'direct write blocked until the three general policies are accepted');
select pg_temp.ok(pg_temp.raises($q$update profiles set display_name='Blocked' where id=auth.uid()$q$), 'owner profile edits blocked until acceptance');

select accept_policies('[{"kind":"terms","version":"2026-12-14.1"},{"kind":"privacy","version":"2026-12-14.1"},{"kind":"guidelines","version":"2026-12-14.1"}]');
insert into library (user_id,series_id) select auth.uid(), id from series where slug='consent-fixture';
update profiles set display_name='Accepted' where id=auth.uid();
select pg_temp.ok((select count(*) = 1 from library where user_id=auth.uid()), 'writes pass after current acceptance');

-- A user can still remove their data when consent is stale or absent.
reset role;
delete from policy_acceptances where user_id='00000000-0000-0000-0000-000000004301';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}', true);
delete from library where user_id=auth.uid();
select pg_temp.ok(not exists (select 1 from library where user_id='00000000-0000-0000-0000-000000004301'), 'deletes remain available without current consent');
rollback;
