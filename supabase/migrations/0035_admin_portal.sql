-- 0035 — Separate admin portal: dedicated admin identities, RBAC, mandatory MFA (aal2), audit log, login lockout.
-- Forward-only. NOT YET EXECUTED: written without a local Postgres. Run `npm run test:db` (0035_admin_portal.sql) before deploying.
--
-- WHAT CHANGES FOR EXISTING STAFF: is_admin()/is_moderator()/is_staff() now require (1) an ACTIVE admin_users row and
-- (2) a session at assurance level aal2 (TOTP verified). Existing profiles with role admin/moderator are backfilled into
-- admin_users, but they must enrol TOTP on the admin portal before any moderation RPC or RLS policy lets them in.
-- profiles.role is now only a mirror (it hides staff from public profiles); nothing grants power from it any more.

-- ───────────── 1. admin identities + role permissions ─────────────
create table admin_users (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('super_admin','admin','moderator','support')),
  status text not null default 'active' check (status in ('active','disabled')),
  label text check (label is null or char_length(label) <= 80),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  policy_ack_version text,
  policy_ack_at timestamptz,
  sessions_valid_after timestamptz not null default now()      -- sessions started before this are rejected by the portal
);
create index admin_users_status_idx on admin_users (status, role);
alter table admin_users enable row level security;

-- Mirrors src/lib/portal/perms.ts (a unit test keeps the two in step).
create or replace function admin_role_perms(p_role text) returns text[] language sql immutable as $$
  select case p_role
    when 'super_admin' then array['*']
    when 'admin' then array['portal.access','support.read','support.reply','moderation.review','moderation.act','copyright.decide','content.rating','orphans.approve','users.view','users.suspend','users.dob_correct','audit.read']
    when 'moderator' then array['portal.access','moderation.review','moderation.act','copyright.decide','content.rating','users.view']
    when 'support' then array['portal.access','support.read','support.reply','users.view']
    else array[]::text[] end $$;

create or replace function admin_aal2() returns boolean language sql stable as $$ select coalesce((auth.jwt() ->> 'aal') = 'aal2', false) $$;

-- Active admin role of the caller (any assurance level; the profile must not be suspended).
create or replace function admin_current_role() returns text language sql stable security definer set search_path = public as $$
  select a.role from admin_users a join profiles p on p.id = a.user_id where a.user_id = auth.uid() and a.status = 'active' and not p.suspended $$;

-- Permission check. ALWAYS requires an aal2 (MFA) session.
create or replace function admin_has(p_perm text) returns boolean language sql stable security definer set search_path = public as $$
  select admin_aal2() and exists (
    select 1 from admin_users a join profiles p on p.id = a.user_id
    where a.user_id = auth.uid() and a.status = 'active' and not p.suspended
      and (p_perm = any (admin_role_perms(a.role)) or '*' = any (admin_role_perms(a.role)))) $$;

-- Existing helpers keep their names (15+ policies/RPCs use them) but now come from admin_users + aal2.
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select admin_aal2() and coalesce(admin_current_role() in ('super_admin','admin'), false) $$;
create or replace function is_moderator() returns boolean language sql stable security definer set search_path = public as $$
  select admin_aal2() and coalesce(admin_current_role() = 'moderator', false) $$;
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select admin_aal2() and coalesce(admin_current_role() in ('super_admin','admin','moderator'), false) $$;
create or replace function is_support_staff() returns boolean language sql stable security definer set search_path = public as $$
  select admin_has('support.read') $$;

revoke execute on function admin_current_role(), admin_has(text), admin_aal2() from public, anon;
grant execute on function admin_current_role(), admin_has(text), admin_aal2() to authenticated, service_role;

create policy admin_users_read on admin_users for select using (user_id = auth.uid() or admin_has('admins.manage'));
revoke insert, update, delete on admin_users from anon, authenticated;
revoke all on admin_users from anon;
grant select on admin_users to authenticated;

-- ───────────── 2. keep profiles.role a mirror; lock it against clients ─────────────
create or replace function admin_users_sync_profile() returns trigger language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if tg_op = 'DELETE' then
    update profiles set role = 'reader' where id = old.user_id and role::text in ('admin','moderator');
    return old;
  end if;
  if new.status <> 'active' then return new; end if;                 -- a disabled admin stays hidden from public profiles
  r := case when new.role in ('super_admin','admin') then 'admin' else 'moderator' end;
  update profiles set role = r::user_role where id = new.user_id and role::text is distinct from r;
  return new;
end $$;
create trigger admin_users_sync after insert or update or delete on admin_users for each row execute function admin_users_sync_profile();

-- Legacy path (DBA sets profiles.role): provision a matching admin_users row, still gated by MFA.
create or replace function profiles_role_to_admin_users() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role::text in ('admin','moderator') and not exists (select 1 from admin_users where user_id = new.id) then
    insert into admin_users (user_id, role) values (new.id, case when new.role::text = 'admin' then 'admin' else 'moderator' end);
  end if;
  return null;
end $$;
create trigger profiles_role_to_admin_users after insert or update of role on profiles for each row execute function profiles_role_to_admin_users();

-- Nobody can change a role through the API, not even an admin: roles are provisioned via admin_users only.
create or replace function profiles_role_lock() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and new.role is distinct from old.role then
    raise exception 'roles are managed through the admin portal provisioning, not the API' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_role_lock before update of role on profiles for each row execute function profiles_role_lock();

insert into admin_users (user_id, role)
  select id, case when role::text = 'admin' then 'admin' else 'moderator' end from profiles where role::text in ('admin','moderator')
  on conflict do nothing;

-- ───────────── 3. audit log (append-only) ─────────────
-- admin_audit_log already exists since 0009 (append-only, written by _audit()). It is evolved in place: login attempts have no
-- actor or target, and the portal records role, ip and user agent. Existing rows and _audit() keep working. There is deliberately
-- NO foreign key on actor_id: an FK with ON DELETE SET NULL would try to UPDATE rows the append-only trigger forbids changing.
-- (Found by applying 0001-0035 to a fresh database: the original CREATE TABLE here failed with 42P07.)
alter table admin_audit_log
  alter column actor_id drop not null,
  alter column target_type drop not null,
  alter column target_id drop not null,
  add column if not exists actor_role text,
  add column if not exists ip text,
  add column if not exists user_agent text;
alter table admin_audit_log add constraint admin_audit_action_len check (char_length(action) between 3 and 80) not valid;
alter table admin_audit_log add constraint admin_audit_target_type_len check (target_type is null or char_length(target_type) <= 40) not valid;
alter table admin_audit_log add constraint admin_audit_target_id_len check (target_id is null or char_length(target_id) <= 80) not valid;
create index if not exists admin_audit_created_idx on admin_audit_log (created_at desc);
create index if not exists admin_audit_actor_idx on admin_audit_log (actor_id, created_at desc);
create index if not exists admin_audit_action_idx on admin_audit_log (action, created_at desc);
drop policy if exists audit_admin_read on admin_audit_log;      -- 0009's is_admin()-only policy; replaced by the permission-based one
create policy admin_audit_read on admin_audit_log for select using (admin_has('audit.read'));
revoke all on admin_audit_log from anon, authenticated;
grant select on admin_audit_log to authenticated;

create or replace function admin_audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'admin_audit_log is append-only' using errcode = '42501'; end $$;
drop trigger if exists admin_audit_no_change on admin_audit_log;
create trigger admin_audit_no_change before update or delete on admin_audit_log for each row execute function admin_audit_immutable();
create trigger admin_audit_no_truncate before truncate on admin_audit_log for each statement execute function admin_audit_immutable();

-- Any active admin session (even before MFA) may write its own audit rows; the actor is always the caller.
create or replace function admin_log(p_action text, p_target_type text default null, p_target_id text default null, p_detail jsonb default '{}', p_ip text default null, p_ua text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r text := admin_current_role();
begin
  if r is null then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into admin_audit_log (actor_id, actor_role, action, target_type, target_id, detail, ip, user_agent)
    values (auth.uid(), r, left(p_action, 80), left(p_target_type, 40), left(p_target_id, 80), coalesce(p_detail, '{}'), left(p_ip, 64), left(p_ua, 300));
end $$;
revoke execute on function admin_log(text, text, text, jsonb, text, text) from public, anon;
grant execute on function admin_log(text, text, text, jsonb, text, text) to authenticated, service_role;

-- ───────────── 4. login / MFA attempt lockout (service role only) ─────────────
create table admin_login_attempts (
  id bigserial primary key,
  key_hash text not null,          -- sha256 of the lower-cased email, or 'mfa:<user id>'
  ip text,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index admin_login_attempts_key_idx on admin_login_attempts (key_hash, created_at desc);
create index admin_login_attempts_ip_idx on admin_login_attempts (ip, created_at desc);
alter table admin_login_attempts enable row level security;     -- no policies: service role only
revoke all on admin_login_attempts from anon, authenticated;

-- 5 failures per key per 15 minutes (counted since the last success) and 30 failures per IP per hour.
create or replace function admin_login_allowed(p_key_hash text, p_ip text) returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from admin_login_attempts where key_hash = p_key_hash and not ok and created_at > now() - interval '15 minutes'
            and created_at > coalesce((select max(created_at) from admin_login_attempts where key_hash = p_key_hash and ok), '-infinity')) < 5
     and (select count(*) from admin_login_attempts where ip = p_ip and not ok and created_at > now() - interval '1 hour') < 30 $$;
create or replace function admin_login_record(p_key_hash text, p_ip text, p_ok boolean) returns void language sql security definer set search_path = public as $$
  insert into admin_login_attempts (key_hash, ip, ok) values (left(p_key_hash, 80), left(p_ip, 64), p_ok);
  insert into admin_audit_log (actor_id, actor_role, action, detail, ip)
    values (null, null, case when p_ok then 'login_attempt_ok' else 'login_attempt_failed' end, jsonb_build_object('key', left(p_key_hash, 12)), left(p_ip, 64)) $$;
create or replace function admin_login_purge() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin delete from admin_login_attempts where created_at < now() - interval '30 days'; get diagnostics n = row_count; return n; end $$;
revoke execute on function admin_login_allowed(text, text), admin_login_record(text, text, boolean), admin_login_purge() from public, anon, authenticated;
grant execute on function admin_login_allowed(text, text), admin_login_record(text, text, boolean), admin_login_purge() to service_role;

-- ───────────── 5. session state, policy acknowledgement, provisioning, management ─────────────
create or replace function admin_session_state() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', a.role, 'status', a.status, 'policy_ack_version', a.policy_ack_version, 'sessions_valid_after', a.sessions_valid_after,
                            'suspended', p.suspended, 'aal2', admin_aal2())
  from admin_users a join profiles p on p.id = a.user_id where a.user_id = auth.uid() $$;

create or replace function admin_touch_login() returns void language plpgsql security definer set search_path = public as $$
begin
  if admin_current_role() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update admin_users set last_login_at = now() where user_id = auth.uid();
end $$;

-- Separate policy flow for staff (not the public legal-consent screen).
create or replace function admin_ack_policy(p_version text) returns void language plpgsql security definer set search_path = public as $$
begin
  if admin_current_role() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_version is null or char_length(p_version) not between 3 and 40 then raise exception 'invalid version' using errcode = '22023'; end if;
  update admin_users set policy_ack_version = p_version, policy_ack_at = now() where user_id = auth.uid();
  insert into admin_audit_log (actor_id, actor_role, action, detail) values (auth.uid(), admin_current_role(), 'policy_ack', jsonb_build_object('version', p_version));
end $$;

-- Manual provisioning only (service role, e.g. scripts/provision-admin.mjs). There is no public path to this function.
create or replace function admin_provision(p_user uuid, p_role text, p_label text default null, p_by uuid default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_role not in ('super_admin','admin','moderator','support') then raise exception 'invalid role' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'unknown user' using errcode = 'P0002'; end if;
  insert into admin_users (user_id, role, label, created_by) values (p_user, p_role, left(p_label, 80), p_by)
    on conflict (user_id) do update set role = excluded.role, status = 'active', label = coalesce(excluded.label, admin_users.label), sessions_valid_after = now();
  insert into admin_audit_log (actor_id, action, target_type, target_id, detail) values (p_by, 'admin_provisioned', 'admin', p_user::text, jsonb_build_object('role', p_role));
end $$;

create or replace function admin_directory() returns table (user_id uuid, email text, role text, status text, label text, last_login_at timestamptz, created_at timestamptz, policy_ack_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not admin_has('admins.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select a.user_id, u.email::text, a.role, a.status, a.label, a.last_login_at, a.created_at, a.policy_ack_at from admin_users a join auth.users u on u.id = a.user_id order by a.created_at;
end $$;

create or replace function admin_manage(p_user uuid, p_action text, p_role text default null) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t admin_users%rowtype;
begin
  if not admin_has('admins.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action not in ('disable','enable','set_role','revoke_sessions') then raise exception 'invalid action' using errcode = '22023'; end if;
  select * into t from admin_users where user_id = p_user for update;
  if not found then raise exception 'admin not found' using errcode = 'P0002'; end if;
  if p_user = me and p_action in ('disable','set_role') then raise exception 'you cannot change your own access' using errcode = '22023'; end if;
  if t.role = 'super_admin' and t.status = 'active' and p_action in ('disable','set_role') and (p_action = 'disable' or p_role is distinct from 'super_admin')
     and (select count(*) from admin_users where role = 'super_admin' and status = 'active') <= 1 then
    raise exception 'cannot remove the last active super admin' using errcode = '22023';
  end if;
  if p_action = 'disable' then update admin_users set status = 'disabled', sessions_valid_after = now() where user_id = p_user;
  elsif p_action = 'enable' then update admin_users set status = 'active', sessions_valid_after = now() where user_id = p_user;
  elsif p_action = 'revoke_sessions' then update admin_users set sessions_valid_after = now() where user_id = p_user;
  else
    if p_role not in ('super_admin','admin','moderator','support') then raise exception 'invalid role' using errcode = '22023'; end if;
    update admin_users set role = p_role, sessions_valid_after = now() where user_id = p_user;
  end if;
  insert into admin_audit_log (actor_id, actor_role, action, target_type, target_id, detail)
    values (me, admin_current_role(), 'admin_' || p_action, 'admin', p_user::text, jsonb_build_object('role', p_role, 'previous_role', t.role, 'previous_status', t.status));
end $$;

revoke execute on function admin_session_state(), admin_touch_login(), admin_ack_policy(text), admin_directory(), admin_manage(uuid, text, text) from public, anon;
grant execute on function admin_session_state(), admin_touch_login(), admin_ack_policy(text), admin_directory(), admin_manage(uuid, text, text) to authenticated, service_role;
revoke execute on function admin_provision(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function admin_provision(uuid, text, text, uuid) to service_role;
