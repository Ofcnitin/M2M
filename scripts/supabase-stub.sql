-- Supabase manages these roles; a plain PostgreSQL instance does not have them.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create or replace function auth.uid() returns uuid language plpgsql stable as $$
declare claims text; sub text;
begin
  claims := current_setting('request.jwt.claims', true);
  if claims is null or claims = '' then return null; end if;
  sub := (claims::jsonb ->> 'sub');
  if sub is null then return null; end if;
  return sub::uuid;
exception when others then return null;
end $$;
create or replace function auth.role() returns text language plpgsql stable as $$
declare claims text;
begin
  claims := current_setting('request.jwt.claims', true);
  if claims is null or claims = '' then return null; end if;
  return claims::jsonb ->> 'role';
exception when others then return null;
end $$;
create or replace function auth.jwt() returns jsonb language plpgsql stable as $$
declare claims text;
begin
  claims := current_setting('request.jwt.claims', true);
  if claims is null or claims = '' then return '{}'::jsonb; end if;
  return claims::jsonb;
exception when others then return '{}'::jsonb;
end $$;
grant usage on schema auth to anon, authenticated, service_role;
-- Emulate Supabase default privileges: objects created by postgres in public are
-- accessible to anon/authenticated (RLS is the gate) and fully to service_role.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;

-- Minimal stand-in for GoTrue's session table (used by list_my_sessions / revoke_my_session in 0036).
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  not_after timestamptz,
  user_agent text,
  ip inet
);
