-- 0036 — Settings completion: cross-device preferences, account deletion with a grace period, session list/revoke.
-- Forward-only. NOT YET EXECUTED: written without a local Postgres (and never run against a real Supabase project: the auth.sessions
-- access in section 3 depends on the hosted auth schema and MUST be verified there).

-- ───────────── 1. synced preferences ─────────────
create table user_preferences (
  user_id uuid primary key references profiles on delete cascade,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  motion text not null default 'system' check (motion in ('system','reduce')),
  contrast text not null default 'normal' check (contrast in ('normal','high')),
  reader jsonb not null default '{}' check (jsonb_typeof(reader) = 'object' and pg_column_size(reader) <= 512),
  updated_at timestamptz not null default now()
);
alter table user_preferences enable row level security;
create policy user_preferences_own on user_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on user_preferences from anon;
grant select, insert, update on user_preferences to authenticated;
-- The server clock is the authority for "newer wins" (clients compare against updated_at).
create or replace function user_preferences_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger user_preferences_touch before insert or update on user_preferences for each row execute function user_preferences_touch();

-- ───────────── 2. account deletion (request -> 14-day grace -> purge job) ─────────────
create table account_deletion_requests (
  user_id uuid primary key references profiles on delete cascade,
  requested_at timestamptz not null default now(),
  scheduled_for timestamptz not null
);
alter table account_deletion_requests enable row level security;
create policy account_deletion_own on account_deletion_requests for select using (user_id = auth.uid());
revoke all on account_deletion_requests from anon, authenticated;
grant select on account_deletion_requests to authenticated;

-- Staff identities are removed through admin management, never self-service. A second request never extends the date.
create or replace function request_account_deletion() returns timestamptz language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); at timestamptz;
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  if admin_current_role() is not null then raise exception 'staff accounts cannot be deleted here' using errcode = '42501'; end if;
  insert into account_deletion_requests (user_id, scheduled_for) values (uid, now() + interval '14 days') on conflict (user_id) do nothing;
  select scheduled_for into at from account_deletion_requests where user_id = uid;
  return at;
end $$;
create or replace function cancel_account_deletion() returns void language sql security definer set search_path = public as $$
  delete from account_deletion_requests where user_id = auth.uid() $$;

-- Pending-deletion accounts disappear from public profiles, follower lists and the follow RPC (the owner still sees their own).
create or replace function can_view_profile(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p where p.id = pid and not p.suspended and p.role::text not in ('admin','moderator')
      and (p.id = auth.uid()
           or (not exists (select 1 from account_deletion_requests d where d.user_id = p.id)
               and (p.profile_visibility = 'public' or (p.profile_visibility = 'members' and auth.uid() is not null))))
  ) $$;

-- For the worker's purge job (service role). Returns the user ids that are due and their ticket ids (to delete private attachments).
create or replace function accounts_due_for_deletion(p_limit int default 20) returns table (user_id uuid, ticket_ids uuid[])
language sql stable security definer set search_path = public as $$
  select d.user_id, coalesce((select array_agg(t.id) from support_tickets t where t.user_id = d.user_id), '{}'::uuid[])
  from account_deletion_requests d
  where d.scheduled_for <= now() and not exists (select 1 from admin_users a where a.user_id = d.user_id)
  order by d.scheduled_for limit least(greatest(coalesce(p_limit, 20), 1), 100) $$;

revoke execute on function request_account_deletion(), cancel_account_deletion() from public, anon;
grant execute on function request_account_deletion(), cancel_account_deletion() to authenticated;
revoke execute on function accounts_due_for_deletion(int) from public, anon, authenticated;
grant execute on function accounts_due_for_deletion(int) to service_role;

-- ───────────── 3. sessions (reads the hosted auth schema; VERIFY on a real project) ─────────────
create or replace function list_my_sessions() returns table (id uuid, created_at timestamptz, last_active timestamptz, user_agent text, ip text, is_current boolean)
language plpgsql stable security definer set search_path = public as $$
declare cur uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if auth.uid() is null then raise exception 'sign in required' using errcode = '28000'; end if;
  return query select s.id, s.created_at, s.updated_at, s.user_agent::text, host(s.ip)::text, (s.id = cur)
    from auth.sessions s where s.user_id = auth.uid() and (s.not_after is null or s.not_after > now()) order by s.updated_at desc limit 50;
end $$;

-- Deleting the session removes its refresh tokens (cascade), so that device cannot renew; its current access token lives until it expires (<= JWT expiry).
create or replace function revoke_my_session(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare cur uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid; n int;
begin
  if auth.uid() is null then raise exception 'sign in required' using errcode = '28000'; end if;
  if p_id is not distinct from cur then raise exception 'use sign out for this device' using errcode = '22023'; end if;
  delete from auth.sessions where id = p_id and user_id = auth.uid();
  get diagnostics n = row_count; return n > 0;
end $$;
revoke execute on function list_my_sessions(), revoke_my_session(uuid) from public, anon;
grant execute on function list_my_sessions(), revoke_my_session(uuid) to authenticated;
