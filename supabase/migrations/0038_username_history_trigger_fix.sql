-- 0038: signed-in users could never change their username.
-- profiles_identity_guard() (0032) is SECURITY INVOKER on purpose (it must see the real caller), but it called
-- record_username_change(), whose EXECUTE was revoked from `authenticated`: every client rename failed with
-- "permission denied for function record_username_change". History is now written by a separate AFTER UPDATE trigger
-- that is SECURITY DEFINER; a trigger function needs no EXECUTE privilege from the firing role, so nothing new is exposed.

create or replace function profiles_username_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into username_history (user_id, old_username) values (old.id, old.username);
  return null;
end $$;
revoke execute on function profiles_username_history() from public, anon, authenticated;
drop trigger if exists profiles_username_history on profiles;
create trigger profiles_username_history after update of username on profiles
  for each row when (old.username is distinct from new.username) execute function profiles_username_history();

create or replace function profiles_identity_guard() returns trigger language plpgsql set search_path = public as $$
declare client boolean := current_user in ('authenticated', 'anon') and not coalesce(is_admin(), false); verdict text;
begin
  if client then
    new.follower_count := old.follower_count;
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
    new.username_changed_at := now();   -- history row is written by profiles_username_history (AFTER trigger)
  end if;
  return new;
end $$;
