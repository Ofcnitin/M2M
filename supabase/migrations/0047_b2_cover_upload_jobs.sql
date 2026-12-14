-- 0047: durable cover upload registration for polling-based B2 processing.
create table if not exists cover_upload_jobs (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references series(id) on delete cascade,
  object_key text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  expected_size bigint not null check (expected_size between 1 and 8388608),
  status text not null default 'pending' check (status in ('pending','processing','complete','failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists cover_upload_jobs_due on cover_upload_jobs(status,created_at) where status in ('pending','processing');
alter table cover_upload_jobs enable row level security;
revoke all on cover_upload_jobs from anon, authenticated;

create or replace function register_cover_upload(
  p_series_id uuid, p_object_key text, p_mime_type text, p_expected_size bigint
) returns uuid language plpgsql security definer set search_path = public as $$
declare rating text; jid uuid;
begin
  if auth.uid() is null or not owns_series(p_series_id) or not _creator_can_publish() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select content_rating into rating from series where id = p_series_id;
  if rating not in ('everyone','teen','mature') then raise exception 'invalid content rating'; end if;
  if p_mime_type not in ('image/jpeg','image/png','image/webp') or p_expected_size < 1 or p_expected_size > 8388608 then
    raise exception 'invalid cover metadata';
  end if;
  if p_object_key !~ ('^' || case when rating = 'mature' then 'restricted/' else '' end ||
      p_series_id::text || '/cover/[0-9a-fA-F-]{36}\\.(jpg|png|webp)$') then
    raise exception 'cover key does not match series privacy';
  end if;
  insert into cover_upload_jobs(series_id,object_key,mime_type,expected_size)
  values(p_series_id,p_object_key,p_mime_type,p_expected_size)
  returning id into jid;
  return jid;
end $$;
revoke execute on function register_cover_upload(uuid,text,text,bigint) from public, anon;
grant execute on function register_cover_upload(uuid,text,text,bigint) to authenticated;

revoke all on cover_upload_jobs from service_role;
grant select, update on cover_upload_jobs to service_role;
