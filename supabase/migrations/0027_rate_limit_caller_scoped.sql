-- 0027 — rate_limit_hit() is callable by any signed-in client through PostgREST, so a caller-supplied key
-- could be used to exhaust ANOTHER user's budget (e.g. key "progress:<victim uid>"). Fix: the counter key is
-- always prefixed with the CALLER's auth.uid() inside the function. A caller can only ever spend their own
-- budget. service_role (no auth.uid()) keeps the unscoped behaviour for trusted server-side keys.
create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  lim int := least(greatest(coalesce(p_limit, 1), 1), 10000);
  win int := least(greatest(coalesce(p_window_seconds, 60), 1), 86400);
  uid uuid := auth.uid();
  k text;
  bucket timestamptz;
  current_hits int;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 100 then raise exception 'invalid rate limit key'; end if;
  if uid is null and coalesce(auth.role(), '') <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  k := case when uid is null then p_key else uid::text || ':' || p_key end;
  bucket := to_timestamp(floor(extract(epoch from clock_timestamp()) / win) * win);
  insert into rate_limit_counters as c (key, window_start, hits) values (k, bucket, 1)
    on conflict (key, window_start) do update set hits = c.hits + 1
    returning hits into current_hits;
  if random() < 0.01 then delete from rate_limit_counters where window_start < now() - interval '1 day'; end if;
  return current_hits <= lim;
end $$;
revoke execute on function rate_limit_hit(text, int, int) from public, anon;
grant execute on function rate_limit_hit(text, int, int) to authenticated, service_role;
