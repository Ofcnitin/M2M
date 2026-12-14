-- 0032 — Universal Reader/Creator profiles (forward-only, additive). NOT YET EXECUTED: written without a local
-- Postgres. Run `npm run test:db` (applies 0001-0032 and supabase/tests/0032_universal_profiles.sql) before deploying.
--
-- Reuses profiles / creator_profiles / follows / library / reading_progress. Adds only what is missing:
-- profile columns, username safety, atomic follower counters, favourites and privacy-aware read RPCs.
-- profiles_read (using true) from 0001 is unchanged, so profile_visibility is enforced by the RPCs below
-- (get_public_profile & co.) and by the /u pages; direct table reads still expose the public columns.

-- ───────────── 1. profile columns ─────────────
alter table profiles
  add column if not exists banner_url text,
  add column if not exists headline text check (headline is null or char_length(headline) <= 80),
  add column if not exists location text check (location is null or char_length(location) <= 60),
  add column if not exists profile_visibility text not null default 'public' check (profile_visibility in ('public','members','private')),
  add column if not exists show_reading_activity boolean not null default false,  -- reading history is never public by default
  add column if not exists show_reading_lists boolean not null default false,
  add column if not exists show_favourites boolean not null default false,
  add column if not exists show_following boolean not null default true,
  add column if not exists username_changed_at timestamptz,
  add column if not exists follower_count int not null default 0 check (follower_count >= 0),
  add column if not exists following_count int not null default 0 check (following_count >= 0);

-- Column-level select (0025 revoked table-wide select). Privacy flags other than visibility stay private to the owner/RPCs.
grant select (banner_url, headline, location, profile_visibility, follower_count, following_count) on profiles to anon, authenticated;

alter table creator_profiles
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references profiles on delete set null;

-- ───────────── 2. usernames: reserved names, history, impersonation (look-alike) protection ─────────────
create table if not exists username_reserved (name text primary key check (name = lower(name)));
insert into username_reserved (name) values
  ('admin'),('administrator'),('root'),('support'),('help'),('m2m'),('m2m_official'),('official'),('staff'),('moderator'),('mod'),
  ('system'),('security'),('legal'),('privacy'),('terms'),('abuse'),('billing'),('payments'),('api'),('www'),('mail'),('null'),
  ('undefined'),('anonymous'),('creator'),('reader'),('studio'),('settings'),('login'),('logout'),('register'),('signup'),
  ('notifications'),('discover'),('library'),('series'),('read'),('about'),('contact'),('team'),('press'),('guidelines'),
  ('copyright'),('welcome'),('age'),('me'),('u'),('verified'),('trust'),('safety')
on conflict do nothing;
alter table username_reserved enable row level security;   -- no policies: reachable only through the SECURITY DEFINER functions

create table if not exists username_history (
  id bigserial primary key,
  user_id uuid not null references profiles on delete cascade,
  old_username text not null,
  changed_at timestamptz not null default now()
);
create index if not exists username_history_old_idx on username_history (old_username, changed_at desc);
alter table username_history enable row level security;     -- no policies

-- Look-alike skeleton: 0->o, 1/i->l, 3->e, 5->s, '_' removed, rn->m, vv->w.
create or replace function username_skeleton(u text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(translate(lower(u), '01i35_', 'olles'), 'rn', 'm', 'g'), 'vv', 'w', 'g') $$;
create index if not exists profiles_username_skeleton_idx on profiles (username_skeleton(username));

-- Returns: invalid | reserved | taken | similar | held | available
create or replace function username_availability(p_username text, p_self uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare u text := lower(btrim(coalesce(p_username, '')));
begin
  if u !~ '^[a-z0-9_]{3,30}$' or u ~ '^_|_$|__' then return 'invalid'; end if;
  if p_self is not null and exists (select 1 from profiles where id = p_self and username = u) then return 'available'; end if;
  if exists (select 1 from username_reserved r where r.name = u or username_skeleton(r.name) = username_skeleton(u)) then return 'reserved'; end if;
  if exists (select 1 from profiles where username = u and id is distinct from p_self) then return 'taken'; end if;
  if exists (select 1 from profiles where username_skeleton(username) = username_skeleton(u) and id is distinct from p_self) then return 'similar'; end if;
  if exists (select 1 from username_history h where h.old_username = u and h.user_id is distinct from p_self and h.changed_at > now() - interval '90 days') then return 'held'; end if;
  return 'available';
end $$;
revoke execute on function username_availability(text, uuid) from public, anon;
grant execute on function username_availability(text, uuid) to authenticated, service_role;

create or replace function record_username_change(p_user uuid, p_old text) returns void
language sql security definer set search_path = public as $$ insert into username_history (user_id, old_username) values (p_user, p_old) $$;
revoke execute on function record_username_change(uuid, text) from public, anon, authenticated;

-- Insert: never fail signup. A reserved / look-alike / recently-released name is replaced by a random one.
create or replace function profiles_identity_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if username_availability(new.username, new.id) in ('reserved', 'similar', 'held') then
    new.username := 'user_' || substr(md5(random()::text || new.id::text), 1, 10);
  end if;
  return new;
end $$;
drop trigger if exists profiles_identity_insert on profiles;
create trigger profiles_identity_insert before insert on profiles for each row execute function profiles_identity_insert();

-- Update: NOT security definer on purpose, so current_user is the real caller (same pattern as profiles_guard).
create or replace function profiles_identity_guard() returns trigger language plpgsql set search_path = public as $$
declare client boolean := current_user in ('authenticated', 'anon') and not coalesce(is_admin(), false); verdict text;
begin
  if client then
    new.follower_count := old.follower_count;            -- counters are maintained only by follows_count_sync()
    new.following_count := old.following_count;
    new.username_changed_at := old.username_changed_at;
    if new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null
       and new.avatar_url !~ ('^avatars/' || old.id || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
      raise exception 'invalid avatar location' using errcode = '22023';
    end if;
    if new.banner_url is distinct from old.banner_url and new.banner_url is not null
       and new.banner_url !~ ('^banners/' || old.id || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
      raise exception 'invalid banner location' using errcode = '22023';
    end if;
  end if;
  if new.username is distinct from old.username then
    if client then
      if old.username_changed_at is not null and old.username_changed_at > now() - interval '30 days' then
        raise exception 'username_cooldown' using errcode = '54000';
      end if;
      verdict := username_availability(new.username, old.id);
      if verdict <> 'available' then raise exception 'username_unavailable:%', verdict using errcode = '23505'; end if;
    end if;
    perform record_username_change(old.id, old.username);
    new.username_changed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists profiles_identity_guard on profiles;
create trigger profiles_identity_guard before update on profiles for each row execute function profiles_identity_guard();

-- Verification is staff-only.
create or replace function creator_profiles_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(is_admin(), false) then
    if tg_op = 'INSERT' then new.verified_at := null; new.verified_by := null;
    else new.verified_at := old.verified_at; new.verified_by := old.verified_by; end if;
  end if;
  return new;
end $$;
drop trigger if exists creator_profiles_guard on creator_profiles;
create trigger creator_profiles_guard before insert or update on creator_profiles for each row execute function creator_profiles_guard();

-- ───────────── 3. follows: atomic counters, abuse limit, list index ─────────────
create index if not exists follows_creator_created_idx on follows (creator_id, created_at desc);

create or replace function follows_count_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; d int;
begin
  if tg_op = 'INSERT' then a := new.creator_id; b := new.user_id; d := 1; else a := old.creator_id; b := old.user_id; d := -1; end if;
  perform 1 from profiles where id in (a, b) order by id for update;   -- fixed lock order: no A->B / B->A deadlock
  update profiles set follower_count = greatest(follower_count + d, 0) where id = a;
  update profiles set following_count = greatest(following_count + d, 0) where id = b;
  return null;
end $$;
drop trigger if exists follows_counts on follows;
create trigger follows_counts after insert or delete on follows for each row execute function follows_count_sync();

update profiles p set
  follower_count = (select count(*) from follows f where f.creator_id = p.id),
  following_count = (select count(*) from follows f where f.user_id = p.id);

create or replace function enforce_follow_rate() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if (select count(*) from follows where user_id = new.user_id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'rate limit exceeded: too many follows, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists follows_rate on follows;
create trigger follows_rate before insert on follows for each row execute function enforce_follow_rate();

-- ───────────── 4. favourites ─────────────
create table if not exists favourite_series (
  user_id uuid not null references profiles on delete cascade,
  series_id uuid not null references series on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, series_id)
);
create index if not exists favourite_series_series_idx on favourite_series (series_id);
alter table favourite_series enable row level security;
create policy favourite_series_own on favourite_series for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create or replace function enforce_favourite_cap() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from favourite_series where user_id = new.user_id) >= 100 then
    raise exception 'favourite limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists favourite_cap on favourite_series;
create trigger favourite_cap before insert on favourite_series for each row execute function enforce_favourite_cap();

-- ───────────── 5. read RPCs (visibility enforced here) ─────────────
-- Admin and moderator accounts are never public profiles; suspended accounts are hidden.
create or replace function can_view_profile(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p where p.id = pid and not p.suspended and p.role::text not in ('admin','moderator')
      and (p.id = auth.uid() or p.profile_visibility = 'public' or (p.profile_visibility = 'members' and auth.uid() is not null))
  ) $$;

create or replace function get_public_profile(p_username text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p profiles%rowtype; cp creator_profiles%rowtype; viewer uuid := auth.uid(); self boolean; res jsonb; sc int; cc int;
begin
  select * into p from profiles where username = lower(btrim(p_username));
  if not found or p.suspended or p.role::text in ('admin','moderator') then return null; end if;
  self := viewer is not null and viewer = p.id;
  if not can_view_profile(p.id) then
    return jsonb_build_object('username', p.username, 'restricted', true, 'visibility', p.profile_visibility);
  end if;
  res := jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'banner_url', p.banner_url,
    'biography', p.biography, 'headline', p.headline, 'location', p.location, 'role', p.role::text, 'created_at', p.created_at,
    'follower_count', p.follower_count, 'following_count', p.following_count, 'is_self', self,
    'viewer_follows', viewer is not null and exists (select 1 from follows f where f.user_id = viewer and f.creator_id = p.id),
    'show_following', p.show_following or self);
  if self then
    res := res || jsonb_build_object('privacy', jsonb_build_object('profile_visibility', p.profile_visibility,
      'show_reading_activity', p.show_reading_activity, 'show_reading_lists', p.show_reading_lists,
      'show_favourites', p.show_favourites, 'show_following', p.show_following));
  end if;
  select * into cp from creator_profiles where user_id = p.id;
  if found then
    select count(*) into sc from series s where s.creator_id = p.id and s.visibility = 'published' and series_is_public(s.id);
    select count(*) into cc from chapters c join series s on s.id = c.series_id
      where s.creator_id = p.id and s.visibility = 'published' and c.publication_status = 'published' and series_is_public(s.id);
    res := res || jsonb_build_object('creator', jsonb_build_object('slug', cp.creator_slug, 'portfolio_url', cp.portfolio_url,
      'social_links', cp.social_links, 'verified', cp.verified_at is not null, 'series_count', sc, 'chapter_count', cc));
  end if;
  return res;
end $$;

create or replace function get_profile_collections(p_username text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p profiles%rowtype; self boolean; res jsonb := '{}'::jsonb; x jsonb;
begin
  select * into p from profiles where username = lower(btrim(p_username));
  if not found or not can_view_profile(p.id) then return null; end if;
  self := auth.uid() is not null and auth.uid() = p.id;
  res := jsonb_build_object('is_self', self);
  if p.show_favourites or self then
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'title', s.title, 'cover_url', s.cover_url, 'content_rating', s.content_rating) order by f.created_at desc), '[]')
      into x from (select * from favourite_series where user_id = p.id order by created_at desc limit 24) f
      join series s on s.id = f.series_id where series_is_public(s.id);
    res := res || jsonb_build_object('favourites', x, 'favourites_public', p.show_favourites);
  end if;
  if p.show_reading_lists or self then
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'title', s.title, 'cover_url', s.cover_url, 'content_rating', s.content_rating, 'status', l.reading_status::text) order by l.added_at desc), '[]')
      into x from (select * from library where user_id = p.id order by added_at desc limit 60) l
      join series s on s.id = l.series_id where series_is_public(s.id);
    res := res || jsonb_build_object('lists', x, 'lists_public', p.show_reading_lists);
  end if;
  if p.show_reading_activity or self then
    select coalesce(jsonb_agg(jsonb_build_object('series_id', s.id, 'slug', s.slug, 'title', s.title, 'cover_url', s.cover_url, 'content_rating', s.content_rating,
        'chapter_id', rp.chapter_id, 'completed', rp.completed, 'updated_at', rp.updated_at) order by rp.updated_at desc), '[]')
      into x from (select * from reading_progress where user_id = p.id order by updated_at desc limit 10) rp
      join series s on s.id = rp.series_id where series_is_public(s.id);
    res := res || jsonb_build_object('activity', x, 'activity_public', p.show_reading_activity);
  end if;
  return res;
end $$;

create or replace function list_profile_follows(p_username text, p_kind text, p_limit int default 24, p_offset int default 0)
returns table (username text, display_name text, avatar_url text, role text, followed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare p profiles%rowtype; lim int := least(greatest(coalesce(p_limit, 24), 1), 50); off int := greatest(coalesce(p_offset, 0), 0);
begin
  select * into p from profiles where profiles.username = lower(btrim(p_username));
  if not found or not can_view_profile(p.id) then return; end if;
  if p_kind = 'followers' then
    return query select q.username, q.display_name, q.avatar_url, q.role::text, f.created_at
      from follows f join profiles q on q.id = f.user_id where f.creator_id = p.id and not q.suspended and q.role::text not in ('admin','moderator')
      order by f.created_at desc limit lim offset off;
  elsif p_kind = 'following' then
    if not (p.show_following or p.id = auth.uid()) then return; end if;
    return query select q.username, q.display_name, q.avatar_url, q.role::text, f.created_at
      from follows f join profiles q on q.id = f.creator_id where f.user_id = p.id and not q.suspended and q.role::text not in ('admin','moderator')
      order by f.created_at desc limit lim offset off;
  end if;
end $$;

create or replace function follow_user(p_target uuid) returns table (is_following boolean, follower_count int)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  if uid = p_target then raise exception 'cannot follow yourself' using errcode = '22023'; end if;
  if exists (select 1 from profiles where id = uid and suspended) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not can_view_profile(p_target) or exists (select 1 from profiles where id = p_target and profile_visibility = 'private') then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  insert into follows (user_id, creator_id) values (uid, p_target) on conflict do nothing;
  return query select true, p.follower_count from profiles p where p.id = p_target;
end $$;

create or replace function unfollow_user(p_target uuid) returns table (is_following boolean, follower_count int)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  delete from follows where user_id = uid and creator_id = p_target;
  return query select false, p.follower_count from profiles p where p.id = p_target;
end $$;

revoke execute on function can_view_profile(uuid), get_public_profile(text), get_profile_collections(text), list_profile_follows(text, text, int, int), follow_user(uuid), unfollow_user(uuid) from public;
grant execute on function can_view_profile(uuid), get_public_profile(text), get_profile_collections(text), list_profile_follows(text, text, int, int) to anon, authenticated, service_role;
grant execute on function follow_user(uuid), unfollow_user(uuid) to authenticated, service_role;
