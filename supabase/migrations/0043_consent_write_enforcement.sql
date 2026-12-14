-- 0043: enforce current general policy consent at the database write boundary.
-- Middleware is only a UI/API safeguard; direct authenticated PostgREST writes must be gated too.
-- Deletions remain available so users can remove content and exercise data rights.

create or replace function require_current_general_policy_acceptance()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  -- Service-role jobs and database maintenance have no end-user identity.
  if uid is null then return new; end if;

  -- Age declarations and follow counters must remain usable without general-policy consent.
  -- Only owner-editable profile fields are part of the general write gate.
  if tg_table_name = 'profiles' then
    -- Keep accesses to profile-only columns inside this branch. Trigger NEW is a
    -- generic record, and SQL boolean expressions need not short-circuit.
    if not (
      new.username is distinct from old.username
      or new.display_name is distinct from old.display_name
      or new.avatar_url is distinct from old.avatar_url
      or new.biography is distinct from old.biography
      or new.banner_url is distinct from old.banner_url
      or new.headline is distinct from old.headline
      or new.location is distinct from old.location
      or new.profile_visibility is distinct from old.profile_visibility
      or new.show_reading_activity is distinct from old.show_reading_activity
      or new.show_reading_lists is distinct from old.show_reading_lists
      or new.show_favourites is distinct from old.show_favourites
      or new.show_following is distinct from old.show_following
      or new.show_mature_content is distinct from old.show_mature_content
      or new.excluded_warnings is distinct from old.excluded_warnings
    ) then return new; end if;
  end if;

  if exists (
    select 1
    from unnest(array['terms', 'privacy', 'guidelines']) as required(kind)
    where not exists (
      select 1 from policy_acceptances a
      where a.user_id = uid
        and a.kind = required.kind
        and a.version = current_policy_version(required.kind)
    )
  ) then
    raise exception 'current policy acceptance required' using errcode = '42501';
  end if;

  return new;
end
$$;

do $$
declare table_name text;
begin
  -- User-authored or user-owned writes. Exclude policy_acceptances (its dedicated RPC is the
  -- only insert path), account deletion requests (right-to-delete), and system/audit tables.
  foreach table_name in array array[
    'creator_profiles', 'series', 'series_contributors', 'series_genres', 'chapters',
    'chapter_assets', 'reading_progress', 'library', 'follows', 'comments', 'reports',
    'likes', 'ratings', 'notification_preferences', 'copyright_cases',
    'contributor_permissions', 'support_tickets', 'support_messages', 'support_attachments',
    'support_events', 'support_ai_conversations', 'support_ai_messages', 'user_preferences'
  ] loop
    execute format('drop trigger if exists %I on public.%I', table_name || '_legal_consent_guard', table_name);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.require_current_general_policy_acceptance()',
      table_name || '_legal_consent_guard', table_name
    );
  end loop;
end
$$;

drop trigger if exists profiles_legal_consent_guard on public.profiles;
create trigger profiles_legal_consent_guard
  before update on public.profiles
  for each row execute function public.require_current_general_policy_acceptance();

revoke all on function require_current_general_policy_acceptance() from public, anon, authenticated;
