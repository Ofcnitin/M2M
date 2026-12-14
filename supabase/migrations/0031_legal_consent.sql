-- 0031: general legal consent (Terms, Privacy Policy, Community & Content Guidelines) and creator publishing terms
-- re-acceptance, recorded server-side with the policy version.
--
-- Deliberately separate from age verification (age_policy_acceptances, 0023): this migration does not read or
-- write any age column. Creator terms keep their existing record in creator_profiles (0009); re-acceptance of a
-- newer creator-terms version updates that row AND appends an acceptance here, so history is preserved.
--
-- Existing accounts have no acceptance rows, so every signed-in user is asked to accept once after deployment.
--
-- Policy versions are rows, not code constants: publishing a new version is a new migration inserting a row.
-- src/lib/legal.ts must be bumped in the same release (tests/legal.test.ts checks that they agree).
--
-- RECOVERY / ROLLBACK (never edit this file after it has been applied; add 0032 instead):
--   drop function accept_policies(jsonb); drop function my_pending_policies(); drop function current_policy_version(text);
--   drop table policy_acceptances; drop table legal_policy_versions;
--   Dropping policy_acceptances DESTROYS the consent evidence: export it first (copy to a CSV) if it has been in use.

create table if not exists legal_policy_versions (
  kind text not null check (kind in ('terms', 'privacy', 'guidelines', 'creator_terms')),
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(\.[0-9]+)?$'),
  effective_at timestamptz not null default now(),
  -- 'draft' = placeholder text that has NOT had legal review. Nothing here claims legal compliance.
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed')),
  primary key (kind, version)
);
alter table legal_policy_versions enable row level security;
drop policy if exists legal_policy_versions_read on legal_policy_versions;
create policy legal_policy_versions_read on legal_policy_versions for select using (true);
revoke all on legal_policy_versions from anon, authenticated;
grant select on legal_policy_versions to anon, authenticated;
-- No client write path: versions are published by migrations only.

insert into legal_policy_versions (kind, version, effective_at, review_status) values
  ('terms', '2026-12-02', '2026-12-02 00:00:00+00', 'draft'),
  ('privacy', '2026-12-02', '2026-12-02 00:00:00+00', 'draft'),
  ('guidelines', '2026-12-02', '2026-12-02 00:00:00+00', 'draft'),
  ('creator_terms', '2026-11-26', '2026-11-26 00:00:00+00', 'draft')
on conflict (kind, version) do nothing;

create table if not exists policy_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  version text not null,
  accepted_at timestamptz not null default now(),
  foreign key (kind, version) references legal_policy_versions (kind, version),
  unique (user_id, kind, version)
);
create index if not exists policy_acceptances_user_idx on policy_acceptances (user_id, accepted_at desc);
alter table policy_acceptances enable row level security;
drop policy if exists policy_acceptances_own_read on policy_acceptances;
create policy policy_acceptances_own_read on policy_acceptances for select using (user_id = auth.uid() or is_admin());
revoke all on policy_acceptances from anon, authenticated;
grant select on policy_acceptances to authenticated;
-- Writes happen only through accept_policies().

-- Acceptance history is evidence: rows can never be changed (account deletion still cascades).
create or replace function policy_acceptances_immutable() returns trigger language plpgsql as $$
begin raise exception 'policy_acceptances rows are immutable'; end $$;
drop trigger if exists policy_acceptances_no_update on policy_acceptances;
create trigger policy_acceptances_no_update before update on policy_acceptances
  for each row execute function policy_acceptances_immutable();

create or replace function current_policy_version(p_kind text) returns text
language sql stable security definer set search_path = public as $$
  select version from legal_policy_versions where kind = p_kind and effective_at <= now()
  order by effective_at desc, version desc limit 1
$$;
revoke execute on function current_policy_version(text) from public, anon;
grant execute on function current_policy_version(text) to authenticated;

-- What the caller still has to accept: current general documents, plus the creator terms for creators whose
-- recorded terms version is not the current one.
create or replace function my_pending_policies() returns table (kind text, version text)
language sql stable security definer set search_path = public as $$
  select k.kind, current_policy_version(k.kind)
  from unnest(array['terms', 'privacy', 'guidelines']) as k(kind)
  where auth.uid() is not null
    and current_policy_version(k.kind) is not null
    and not exists (select 1 from policy_acceptances a
                    where a.user_id = auth.uid() and a.kind = k.kind and a.version = current_policy_version(k.kind))
  union all
  select 'creator_terms', current_policy_version('creator_terms')
  from creator_profiles cp
  where cp.user_id = auth.uid()
    and current_policy_version('creator_terms') is not null
    and cp.terms_version is distinct from current_policy_version('creator_terms')
$$;
revoke execute on function my_pending_policies() from public, anon;
grant execute on function my_pending_policies() to authenticated;

-- p_items: [{"kind": "...", "version": "..."}]. Only the CURRENT version of a kind can be accepted, so a client
-- cannot record acceptance of a stale or invented version.
create or replace function accept_policies(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); item jsonb; k text; v text;
begin
  if uid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 4 then raise exception 'invalid items'; end if;
  for item in select * from jsonb_array_elements(p_items) loop
    k := item ->> 'kind'; v := item ->> 'version';
    if k is null or v is null or current_policy_version(k) is distinct from v then
      raise exception 'policy version is not current' using errcode = '22023';
    end if;
    insert into policy_acceptances (user_id, kind, version) values (uid, k, v) on conflict (user_id, kind, version) do nothing;
    if k = 'creator_terms' then
      update creator_profiles set terms_version = v, terms_accepted_at = now() where user_id = uid;
    end if;
  end loop;
end $$;
revoke execute on function accept_policies(jsonb) from public, anon;
grant execute on function accept_policies(jsonb) to authenticated;
