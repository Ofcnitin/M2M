-- 0040 — Profile privacy, part 2 (forward-only).
-- (1) BUG: /settings/profile read profiles.show_reading_activity, show_reading_lists, show_favourites, show_following and username_changed_at
--     as the signed-in user, but 0032 deliberately made those columns unreadable to clients, so the read failed and the page sent every
--     signed-in user to the login page. my_profile_settings() is the owner-only read for the edit-profile and settings pages.
-- (2) LEAK: headline, location, banner_url, biography, the follower/following counts and profile_visibility were directly selectable by anyone
--     (anon included), whatever profile_visibility said: a private profile's text was one /rest/v1/profiles?select=headline,biography away.
--     Those columns are now readable only through get_public_profile() (0032), which applies public / members / private, and through
--     my_profile_settings() for the owner. username, display_name, avatar_url, role, suspended and created_at stay directly readable because
--     comments, series cards and staff screens join them by design.
-- Deploy this BEFORE the application version that calls my_profile_settings().

create or replace function my_profile_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(t) from (
    select p.username, p.display_name, p.biography, p.avatar_url, p.banner_url, p.headline, p.location, p.profile_visibility,
           p.show_reading_activity, p.show_reading_lists, p.show_favourites, p.show_following
    from profiles p where p.id = auth.uid()
  ) t
$$;
-- Supabase grants EXECUTE on new public functions to anon/authenticated by default (see 0037): signed-in users only.
revoke execute on function my_profile_settings() from public, anon;
grant execute on function my_profile_settings() to authenticated;

revoke select (biography, banner_url, headline, location, profile_visibility, follower_count, following_count) on profiles from anon, authenticated;
