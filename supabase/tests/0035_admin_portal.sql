-- Regression for 0035 (admin portal). NOT YET EXECUTED: written without a local Postgres. Run via `npm run test:db`.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'reset role';
  insert into policy_acceptances (user_id, kind, version)
    select uid, k.kind, current_policy_version(k.kind) from unnest(array['terms','privacy','guidelines']) as k(kind)
    on conflict (user_id, kind, version) do nothing;
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true); execute 'reset role'; execute 'set local role service_role'; end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003501','super@t',  '{"username":"staff_super","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003502','admin@t',  '{"username":"staff_admin","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003503','mod@t',    '{"username":"staff_mod","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003504','supp@t',   '{"username":"staff_supp","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003505','reader@t', '{"username":"plain_reader","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000003506','legacy@t', '{"username":"legacy_admin","date_of_birth":"1990-01-01"}');
select admin_provision('00000000-0000-0000-0000-000000003501','super_admin','Super');
select admin_provision('00000000-0000-0000-0000-000000003502','admin');
select admin_provision('00000000-0000-0000-0000-000000003503','moderator');
select admin_provision('00000000-0000-0000-0000-000000003504','support');
-- legacy path: a DBA flips profiles.role
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003506';

select pg_temp.ok((select role from admin_users where user_id = '00000000-0000-0000-0000-000000003506') = 'admin', 'legacy profiles.role admin is mirrored into admin_users');
select pg_temp.ok((select role::text from profiles where id = '00000000-0000-0000-0000-000000003501') = 'admin', 'super_admin profile mirrors to hidden admin role');
select pg_temp.ok((select role::text from profiles where id = '00000000-0000-0000-0000-000000003504') = 'moderator', 'support profile mirrors to hidden role');
select pg_temp.ok(pg_temp.raises($q$select admin_provision('00000000-0000-0000-0000-000000003505','nonsense')$q$), 'invalid role rejected');

-- a reader opens a ticket (used to prove staff visibility rules)
select pg_temp.as_user('00000000-0000-0000-0000-000000003505', 'aal1');
create temp table _t as select create_support_ticket('reading','Pages will not load','The reader shows blank pages on chapter 3.') as id;

-- MFA is mandatory: aal1 grants nothing, even for a super admin
select pg_temp.as_user('00000000-0000-0000-0000-000000003501', 'aal1');
select pg_temp.ok(not is_admin() and not is_staff() and not is_moderator() and not is_support_staff(), 'aal1 super admin has no power');
select pg_temp.ok(not admin_has('portal.access') and not admin_has('admins.manage'), 'admin_has false at aal1');
select pg_temp.ok((select count(*) from support_tickets) = 0, 'aal1 cannot read tickets');
select pg_temp.ok(admin_current_role() = 'super_admin', 'identity still resolves at aal1 (needed for the MFA step)');
select pg_temp.ok((admin_session_state()->>'aal2')::boolean = false, 'session state reports aal1');

-- RBAC at aal2
select pg_temp.as_user('00000000-0000-0000-0000-000000003501');
select pg_temp.ok(is_admin() and is_staff() and admin_has('admins.manage') and admin_has('audit.read'), 'super admin at aal2');
select pg_temp.as_user('00000000-0000-0000-0000-000000003502');
select pg_temp.ok(is_admin() and is_staff() and admin_has('support.reply') and not admin_has('admins.manage'), 'admin: broad but no admin management');
select pg_temp.as_user('00000000-0000-0000-0000-000000003503');
select pg_temp.ok(is_moderator() and is_staff() and not is_admin() and not is_support_staff() and not admin_has('audit.read') and admin_has('copyright.decide'), 'moderator: moderation only');
select pg_temp.ok((select count(*) from support_tickets) = 0, 'moderator cannot read support tickets');
select pg_temp.as_user('00000000-0000-0000-0000-000000003504');
select pg_temp.ok(is_support_staff() and not is_staff() and not is_admin() and admin_has('support.reply') and not admin_has('moderation.act'), 'support: tickets only, no report-queue access');
select pg_temp.ok((select count(*) from support_tickets) = 1, 'support sees the ticket at aal2');
select staff_reply_support((select id from _t), 'We are looking into it');
select pg_temp.as_user('00000000-0000-0000-0000-000000003505');
select pg_temp.ok(not is_staff() and not is_support_staff() and admin_current_role() is null, 'plain user has no admin identity');
select pg_temp.ok(pg_temp.raises($q$select staff_reply_support((select id from _t),'x')$q$), 'plain user cannot use staff RPC');

-- roles cannot be changed through the API, and admin_users cannot be written by clients
select pg_temp.as_user('00000000-0000-0000-0000-000000003502');
select pg_temp.ok(pg_temp.raises($q$update profiles set role = 'reader' where id = '00000000-0000-0000-0000-000000003504'$q$), 'even an aal2 admin cannot change profiles.role');
select pg_temp.ok(pg_temp.raises($q$insert into admin_users (user_id, role) values ('00000000-0000-0000-0000-000000003505','admin')$q$), 'no client insert into admin_users');
select pg_temp.ok(pg_temp.raises($q$update admin_users set role = 'super_admin' where user_id = '00000000-0000-0000-0000-000000003502'$q$), 'no self-promotion');
select pg_temp.ok(pg_temp.raises($q$select admin_provision('00000000-0000-0000-0000-000000003505','admin')$q$), 'provisioning is service-role only');
select pg_temp.ok((select count(*) from admin_users) = 1, 'a non-super admin only sees their own admin_users row');
select pg_temp.ok(pg_temp.raises($q$select * from admin_directory()$q$), 'directory needs admins.manage');
select pg_temp.ok(pg_temp.raises($q$select admin_manage('00000000-0000-0000-0000-000000003503','disable')$q$), 'admin_manage needs admins.manage');

-- admin management rules
select pg_temp.as_user('00000000-0000-0000-0000-000000003501');
select pg_temp.ok((select count(*) from admin_directory()) = 5, 'super admin sees the directory');
select pg_temp.ok(pg_temp.raises($q$select admin_manage('00000000-0000-0000-0000-000000003501','disable')$q$), 'cannot disable yourself');
select pg_temp.ok(pg_temp.raises($q$select admin_manage('00000000-0000-0000-0000-000000003501','set_role','admin')$q$), 'cannot demote yourself');
select admin_manage('00000000-0000-0000-0000-000000003503','disable');
select pg_temp.as_user('00000000-0000-0000-0000-000000003503');
select pg_temp.ok(not is_staff() and not admin_has('portal.access'), 'disabled admin loses all access immediately');
select pg_temp.ok((admin_session_state()->>'status') = 'disabled', 'state shows disabled (portal then signs them out)');
select pg_temp.as_user('00000000-0000-0000-0000-000000003501');
select admin_manage('00000000-0000-0000-0000-000000003503','enable');
select admin_manage('00000000-0000-0000-0000-000000003504','set_role','moderator');
select pg_temp.ok((select role from admin_users where user_id = '00000000-0000-0000-0000-000000003504') = 'moderator', 'role changed');
-- a second super admin can manage the first (the last-super-admin guard in admin_manage covers concurrent edge cases)
select pg_temp.as_service();
select admin_provision('00000000-0000-0000-0000-000000003502','super_admin');
select pg_temp.as_user('00000000-0000-0000-0000-000000003502');
select admin_manage('00000000-0000-0000-0000-000000003501','disable');
select pg_temp.as_service();
select pg_temp.ok((select status from admin_users where user_id = '00000000-0000-0000-0000-000000003501') = 'disabled', 'a second super admin can disable the first');
select pg_temp.ok((select count(*) from admin_audit_log where action = 'admin_disable') >= 2, 'management actions are audited');
update admin_users set status = 'active' where user_id = '00000000-0000-0000-0000-000000003501';
update admin_users set role = 'admin' where user_id = '00000000-0000-0000-0000-000000003502';
select pg_temp.as_user('00000000-0000-0000-0000-000000003501');
select pg_temp.ok(pg_temp.raises($q$select admin_manage('00000000-0000-0000-0000-000000003501','set_role','admin')$q$), 'self change still refused');

-- suspended staff lose access
select pg_temp.as_service();
update profiles set suspended = true where id = '00000000-0000-0000-0000-000000003501';
select pg_temp.as_user('00000000-0000-0000-0000-000000003501');
select pg_temp.ok(not admin_has('portal.access') and not is_staff(), 'suspended profile blocks admin access');
select pg_temp.as_service();
update profiles set suspended = false where id = '00000000-0000-0000-0000-000000003501';

-- audit log: write as any active admin, read needs audit.read, append-only
select pg_temp.as_user('00000000-0000-0000-0000-000000003504', 'aal1');
select admin_log('mfa_verified', 'admin', '00000000-0000-0000-0000-000000003504', '{"x":1}', '1.2.3.4', 'ua');
select pg_temp.ok((select count(*) from admin_audit_log) = 0, 'moderator-level admin cannot read the audit log');
select pg_temp.as_user('00000000-0000-0000-0000-000000003505', 'aal2');
select pg_temp.ok(pg_temp.raises($q$select admin_log('sneaky')$q$), 'non-admin cannot write audit rows');
select pg_temp.ok((select count(*) from admin_audit_log) = 0, 'non-admin cannot read the audit log');
select pg_temp.as_user('00000000-0000-0000-0000-000000003502');
select pg_temp.ok((select count(*) from admin_audit_log where action = 'mfa_verified') = 1, 'admin with audit.read sees entries');
select pg_temp.ok((select actor_id from admin_audit_log where action = 'mfa_verified') = '00000000-0000-0000-0000-000000003504', 'actor is always the caller');
select pg_temp.ok(pg_temp.raises($q$update admin_audit_log set action = 'tampered'$q$), 'audit rows cannot be updated');
select pg_temp.ok(pg_temp.raises($q$delete from admin_audit_log$q$), 'audit rows cannot be deleted');
select pg_temp.as_service();
select pg_temp.ok(pg_temp.raises($q$delete from admin_audit_log$q$), 'not even service role can delete audit rows');
select pg_temp.ok(pg_temp.raises($q$truncate admin_audit_log$q$), 'not even truncate');

-- login lockout (service role only)
select pg_temp.as_service();
select admin_login_record('hash-a', '9.9.9.9', false) from generate_series(1, 4);
select pg_temp.ok(admin_login_allowed('hash-a', '9.9.9.9'), '4 failures still allowed');
select admin_login_record('hash-a', '9.9.9.9', false);
select pg_temp.ok(not admin_login_allowed('hash-a', '9.9.9.9'), '5 failures locks the account key');
select pg_temp.ok(admin_login_allowed('hash-b', '8.8.8.8'), 'other keys unaffected');
select admin_login_record('hash-a', '9.9.9.9', true);
select pg_temp.ok(admin_login_allowed('hash-a', '7.7.7.7'), 'a success clears the failure window');
select admin_login_record('k' || g, '6.6.6.6', false) from generate_series(1, 30) g;
select pg_temp.ok(not admin_login_allowed('fresh-key', '6.6.6.6'), '30 failures from one IP blocks that IP');
select pg_temp.as_user('00000000-0000-0000-0000-000000003502');
select pg_temp.ok(pg_temp.raises($q$select admin_login_allowed('x','1.1.1.1')$q$), 'authenticated users cannot call the lockout functions');
select pg_temp.ok(pg_temp.raises($q$select * from admin_login_attempts$q$), 'attempts table is unreadable to clients');

-- separate policy flow
select pg_temp.as_user('00000000-0000-0000-0000-000000003502', 'aal1');
select admin_ack_policy('2026-12-v1');
select pg_temp.ok((admin_session_state()->>'policy_ack_version') = '2026-12-v1', 'policy acknowledged and visible in session state');
select pg_temp.as_user('00000000-0000-0000-0000-000000003505');
select pg_temp.ok(pg_temp.raises($q$select admin_ack_policy('2026-12-v1')$q$), 'non-admin cannot acknowledge');

-- anon gets nothing
reset role; set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(pg_temp.raises($q$select * from admin_users$q$), 'anon cannot read admin_users');
select pg_temp.ok(pg_temp.raises($q$select admin_has('portal.access')$q$), 'anon cannot call admin_has');
rollback;
