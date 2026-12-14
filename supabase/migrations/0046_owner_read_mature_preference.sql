-- 0046: Keep the mature-content discovery preference owner-readable without
-- exposing the column through the profiles REST table.
-- 0045 revoked direct SELECT from anon/authenticated; settings must use this
-- authenticated, auth.uid()-scoped SECURITY DEFINER function instead.
create or replace function my_profile_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(t) from (
    select p.username, p.display_name, p.biography, p.avatar_url, p.banner_url,
           p.headline, p.location, p.profile_visibility,
           p.show_reading_activity, p.show_reading_lists, p.show_favourites,
           p.show_following, p.show_mature_content
    from profiles p
    where p.id = auth.uid()
  ) t
$$;

revoke execute on function my_profile_settings() from public, anon;
grant execute on function my_profile_settings() to authenticated;
