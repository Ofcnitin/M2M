-- 0025 — Production-hardening for the v9 release candidate (forward-only).
--
-- Three defects found by auditing the final schema (all migrations applied):
--
-- (1) PII LEAK: profiles_read (0001) is `using (true)`, and 0015/0023 added
--     date_of_birth, age_verification_* and age_policy_* to the SAME table. RLS is
--     ROW level, so any anon or signed-in client could select another user's DOB and
--     age-policy acceptance with the public anon key — hiding them in the UI did not
--     protect anything. Fixed with COLUMN-LEVEL privileges: SELECT on profiles is
--     revoked and re-granted only for public columns. The owner's own DOB and policy
--     state are exposed only through my_age_status() (SECURITY DEFINER, keyed on
--     auth.uid()), so server code can still calculate eligibility.
--
-- (2) NO GLOBAL MATURE SWITCH: mature access depended solely on per-user eligibility.
--     platform_settings.mature_content_enabled (default FALSE = default deny) is now
--     authoritative and enforced in eligibility, every series/chapter/asset RLS
--     policy, publishing, and (in the app/Worker) upload signing and processing.
--     Turning it on is an explicit admin action (set_mature_content_enabled) recorded
--     in the append-only audit log; it is intended to stay OFF until legal review and
--     private-media verification are complete.
--
-- (3) is_mature_eligible(uuid) was executable by every authenticated user, so any
--     account could probe another user's age status. It is now service/internal only;
--     RLS and the app use the argument-less is_mature_eligible_current() instead.
--
-- Also here: DOB is MANDATORY at registration (handle_new_user raises), the DB and
-- the application share the active age-policy version, and a non-admin client cannot
-- create or re-rate a series to 'mature' while the switch is off.

-- ───────────────────────── 1. Platform settings (mature kill switch) ─────────────────────────
create table if not exists platform_settings (
  id boolean primary key default true check (id),
  mature_content_enabled boolean not null default false,
  active_age_policy_version text not null default '2026-11-v1',
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null
);
insert into platform_settings (id) values (true) on conflict (id) do nothing;
alter table platform_settings enable row level security;
-- No client policies: read through mature_content_enabled(), write through
-- set_mature_content_enabled(). The service role bypasses RLS for operations.
revoke all on platform_settings from anon, authenticated;

-- Default-deny: a missing row, missing value or any error yields FALSE.
create or replace function mature_content_enabled() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.mature_content_enabled from platform_settings p where p.id), false)
$$;
revoke execute on function mature_content_enabled() from public;
grant execute on function mature_content_enabled() to anon, authenticated, service_role;

create or replace function active_age_policy_version() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select p.active_age_policy_version from platform_settings p where p.id), '')
$$;
revoke execute on function active_age_policy_version() from public;
grant execute on function active_age_policy_version() to anon, authenticated, service_role;

-- Only an admin may flip the switch; the action is audited. Enabling/disabling also
-- revokes nothing from users — eligibility is recomputed on every request.
create or replace function set_mature_content_enabled(p_enabled boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_admin(), false) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'a reason of at least 10 characters is required';
  end if;
  update platform_settings set mature_content_enabled = coalesce(p_enabled, false),
    updated_at = now(), updated_by = auth.uid() where id;
  if not found then insert into platform_settings (id, mature_content_enabled, updated_by)
    values (true, coalesce(p_enabled, false), auth.uid()); end if;
  perform _audit('mature_content_switch', 'platform_settings', 'global',
    jsonb_build_object('enabled', coalesce(p_enabled, false), 'reason', left(p_reason, 500)));
end $$;
revoke execute on function set_mature_content_enabled(boolean, text) from public, anon;
grant execute on function set_mature_content_enabled(boolean, text) to authenticated;

-- ───────────────────────── 2. Eligibility: kill switch + policy version + no probing ─────────────────────────
-- Final definition (supersedes 0015/0016/0023). Eligible iff ALL of:
--   switch enabled · signed in and not suspended · DOB proves 18+ ·
--   acceptance recorded for the ACTIVE policy version (DB and app agree).
create or replace function is_mature_eligible(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = uid
      and mature_content_enabled()
      and not p.suspended
      and p.date_of_birth is not null
      and p.date_of_birth <= current_date - interval '18 years'
      and p.age_policy_version is not null
      and p.age_policy_version = active_age_policy_version()
      and p.age_policy_accepted_at is not null
  ) $$;
-- Not executable by ordinary users: prevents probing another account's eligibility.
revoke execute on function is_mature_eligible(uuid) from public, anon, authenticated;
grant execute on function is_mature_eligible(uuid) to service_role;

-- Argument-less form used by RLS policies and the app: only ever answers for auth.uid().
create or replace function is_mature_eligible_current() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_mature_eligible(auth.uid()), false)
$$;
revoke execute on function is_mature_eligible_current() from public;
grant execute on function is_mature_eligible_current() to anon, authenticated, service_role;

-- The signed-in user's own age state. Never accepts a user id, so it cannot be used
-- to read anyone else's DOB or acceptance. Returns no row when signed out.
create or replace function my_age_status()
returns table (
  date_of_birth date,
  age_policy_version text,
  age_policy_accepted_at timestamptz,
  suspended boolean,
  mature_eligible boolean,
  mature_content_enabled boolean,
  active_age_policy_version text
) language sql stable security definer set search_path = public as $$
  select p.date_of_birth, p.age_policy_version, p.age_policy_accepted_at, p.suspended,
         is_mature_eligible(p.id), mature_content_enabled(), active_age_policy_version()
  from profiles p where p.id = auth.uid()
$$;
revoke execute on function my_age_status() from public, anon;
grant execute on function my_age_status() to authenticated, service_role;

-- ───────────────────────── 3. profiles: column-level privacy ─────────────────────────
-- Public profile columns only. Date of birth, verification and policy-acceptance
-- columns are NOT selectable by anon/authenticated; they are reachable only through
-- my_age_status() (own row) and is_mature_eligible() (server-side decision).
revoke select on profiles from anon, authenticated;
grant select (id, username, display_name, avatar_url, biography, role, suspended, created_at,
              show_mature_content, excluded_warnings)
  on profiles to anon, authenticated;
-- Profile WRITES stay table-level: RLS (profiles_update_own) and profiles_guard()
-- restrict which columns may change; the guard pins DOB/verification/acceptance.
grant insert, update, delete on profiles to authenticated;

-- ───────────────────────── 4. RLS: mature rows require the switch and eligibility ─────────────────────────
create or replace function series_is_public(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from series s
    where s.id = sid
      and s.visibility in ('published','unlisted')
      and not s.removed_by_moderation
      and (s.content_rating <> 'mature' or is_mature_eligible_current())
  ) $$;

create or replace function chapter_is_public(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chapters c join series s on s.id = c.series_id
    where c.id = cid
      and c.publication_status = 'published'
      and not c.removed_by_moderation
      and s.visibility in ('published','unlisted')
      and not s.removed_by_moderation
      and (s.content_rating <> 'mature' or is_mature_eligible_current())
  ) $$;
revoke execute on function series_is_public(uuid), chapter_is_public(uuid) from public;
grant execute on function series_is_public(uuid), chapter_is_public(uuid) to anon, authenticated, service_role;

-- Re-issued with the mature gate. The creator/admin branches are unchanged.
drop policy if exists series_read on series;
create policy series_read on series for select using (
  (visibility in ('published','unlisted')
    and not removed_by_moderation
    and (content_rating <> 'mature' or is_mature_eligible_current()))
  or creator_id = auth.uid()
  or is_admin()
);

-- ───────────────────────── 5. Mature series cannot be created/re-rated while disabled ─────────────────────────
create or replace function series_mature_guard() returns trigger language plpgsql as $$
begin
  if new.content_rating = 'mature' and not coalesce(mature_content_enabled(), false)
     and current_user in ('authenticated','anon') and not coalesce(is_admin(), false) then
    raise exception 'mature content is disabled platform-wide; series cannot be rated mature'
      using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists series_mature_guard on series;
create trigger series_mature_guard before insert or update on series
  for each row execute function series_mature_guard();

-- ───────────────────────── 6. Publishing: mature chapter needs the switch ON ─────────────────────────
create or replace function publish_chapter(p_chapter uuid, p_at timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid; st chapter_status; total int; ready int; removed boolean; s_removed boolean; s_vis visibility; s_rating content_rating;
begin
  select series_id, publication_status, removed_by_moderation into sid, st, removed
    from chapters where id = p_chapter for update;
  if sid is null or not can_publish_chapters(sid) then raise exception 'not allowed' using errcode = '42501'; end if;
  if removed then raise exception 'removed by moderation'; end if;
  select removed_by_moderation, visibility, content_rating into s_removed, s_vis, s_rating from series where id = sid;
  if s_removed or s_vis = 'archived' then raise exception 'series not publishable'; end if;
  if s_rating = 'mature' and not coalesce(mature_content_enabled(), false) then
    raise exception 'mature content is disabled platform-wide; this chapter cannot be published' using errcode = '42501';
  end if;
  if st not in ('draft','uploading','processing','unpublished','scheduled') then raise exception 'invalid state: %', st; end if;
  perform 1 from chapter_assets where chapter_id = p_chapter for update;
  select count(*), count(*) filter (where processing_status = 'ready') into total, ready
    from chapter_assets where chapter_id = p_chapter;
  if total = 0 or total <> ready then raise exception 'assets not ready'; end if;
  if s_rating = 'mature' and exists (
    select 1 from chapter_assets a where a.chapter_id = p_chapter
      and (a.storage_key is null or a.storage_key not like 'restricted/%')
  ) then raise exception 'mature assets must use private (restricted/) storage; run the media migration' using errcode = '42501'; end if;
  if p_at is not null and p_at > now() then
    update chapters set publication_status = 'scheduled', scheduled_at = p_at where id = p_chapter;
  else
    update chapters set publication_status = 'published', published_at = now(), scheduled_at = null where id = p_chapter;
    update series set updated_at = now() where id = sid;
  end if;
end $$;
revoke execute on function publish_chapter(uuid, timestamptz) from public, anon;
grant execute on function publish_chapter(uuid, timestamptz) to authenticated, service_role;

create or replace function publish_due_chapters() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as (
    select c.id from chapters c join series s on s.id = c.series_id
    where c.publication_status = 'scheduled' and c.scheduled_at <= now() and not c.removed_by_moderation
      and s.visibility <> 'archived' and not s.removed_by_moderation
      -- the global switch is authoritative: nothing mature goes live while it is off
      and (s.content_rating <> 'mature' or coalesce(mature_content_enabled(), false))
      and exists (select 1 from chapter_assets a where a.chapter_id = c.id)
      and not exists (select 1 from chapter_assets a where a.chapter_id = c.id and a.processing_status <> 'ready')
      and not exists (
        select 1 from chapter_assets a
        where a.chapter_id = c.id and s.content_rating = 'mature'
          and (a.storage_key is null or a.storage_key not like 'restricted/%')
      )
    for update skip locked
  ), pub as (
    update chapters c set publication_status = 'published', published_at = now(), scheduled_at = null
    from due where c.id = due.id returning c.series_id
  ), touched as (
    update series set updated_at = now() where id in (select pub.series_id from pub) returning 1
  )
  select count(*) into n from pub;
  return n;
end $$;
revoke all on function publish_due_chapters() from public, anon, authenticated;
grant execute on function publish_due_chapters() to service_role;

-- ───────────────────────── 7. DOB is mandatory for NEW registrations ─────────────────────────
-- Existing accounts without a DOB are untouched (they simply cannot access mature
-- content). A direct call to Supabase Auth with no date_of_birth now fails at the
-- database trigger — the client form is not the enforcement point.
-- Re-issued from 0023 with: DOB required, future/implausible dates rejected, and the
-- under-13 rule evaluated against the DOB itself.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare dob date; uname text; attempt int := 0;
  accepted boolean := (new.raw_user_meta_data->>'age_policy_accepted' = 'true'
                       and coalesce(new.raw_user_meta_data->>'age_policy_version', '') <> '');
  pversion text := nullif(new.raw_user_meta_data->>'age_policy_version', '');
begin
  if new.raw_user_meta_data->>'date_of_birth' is null
     or btrim(new.raw_user_meta_data->>'date_of_birth') = '' then
    raise exception 'date_of_birth is required to register';
  end if;
  begin
    dob := (new.raw_user_meta_data->>'date_of_birth')::date;
  exception when others then
    raise exception 'invalid date_of_birth';
  end;
  if dob is null then raise exception 'date_of_birth is required to register'; end if;
  if dob > current_date then raise exception 'invalid date_of_birth'; end if;
  if dob <= current_date - interval '120 years' then raise exception 'invalid date_of_birth'; end if;
  if dob > current_date - interval '13 years' then raise exception 'users must be 13 or older'; end if;
  uname := coalesce(new.raw_user_meta_data->>'username', 'user_' || substr(replace(new.id::text,'-',''),1,10));
  loop
    begin
      insert into profiles (id, username, display_name, age_confirmed_at, adult_confirmed_at, date_of_birth, age_policy_version, age_policy_accepted_at)
      values (new.id,
        uname,
        coalesce(new.raw_user_meta_data->>'display_name', 'New reader'),
        now(),
        case when new.raw_user_meta_data->>'adult_confirmed' = 'true' then now() end,
        dob,
        case when accepted then pversion end,
        case when accepted then now() end);
      if accepted then
        insert into age_policy_acceptances (user_id, policy_version) values (new.id, pversion);
      end if;
      exit;
    exception when unique_violation then
      attempt := attempt + 1;
      if attempt > 5 then raise; end if;
      uname := left(uname, 24) || '_' || substr(md5(random()::text || new.id::text), 1, 6);
    end;
  end loop;
  return new;
end $$;
