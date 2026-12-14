-- 0028 — Registration hardening (forward-only). Re-issues handle_new_user() from 0025 with:
--   * strict YYYY-MM-DD parsing (rejects 'infinity', 'epoch', 'yesterday', '-infinity' and other free-form
--     date literals that PostgreSQL would otherwise cast);
--   * an age-policy acceptance is recorded ONLY for the CURRENT active_age_policy_version() — a client can no
--     longer write arbitrary version strings into age_policy_acceptances through signup metadata;
--   * adult_confirmed_at is no longer set from client-supplied metadata (it was forgeable and unused for access).
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare raw text; dob date; uname text; attempt int := 0; pversion text; accepted boolean;
begin
  raw := btrim(coalesce(new.raw_user_meta_data->>'date_of_birth', ''));
  if raw = '' then raise exception 'date_of_birth is required to register'; end if;
  if raw !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid date_of_birth'; end if;
  begin
    dob := raw::date;
  exception when others then
    raise exception 'invalid date_of_birth';
  end;
  if dob > current_date then raise exception 'invalid date_of_birth'; end if;
  if dob <= current_date - interval '120 years' then raise exception 'invalid date_of_birth'; end if;
  if dob > current_date - interval '13 years' then raise exception 'users must be 13 or older'; end if;

  pversion := nullif(new.raw_user_meta_data->>'age_policy_version', '');
  accepted := new.raw_user_meta_data->>'age_policy_accepted' = 'true' and pversion = active_age_policy_version();

  uname := coalesce(new.raw_user_meta_data->>'username', 'user_' || substr(replace(new.id::text,'-',''),1,10));
  loop
    begin
      insert into profiles (id, username, display_name, age_confirmed_at, date_of_birth, age_policy_version, age_policy_accepted_at)
      values (new.id, uname, coalesce(new.raw_user_meta_data->>'display_name', 'New reader'), now(), dob,
              case when accepted then pversion end, case when accepted then now() end);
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
