-- 0026 — Shared rate limiting for a distributed/serverless deployment.
--
-- The in-memory limiter in src/lib/rate-limit.ts only limits one process; on Cloudflare
-- Workers (and any multi-instance deployment) the effective limit is (limit x instances).
-- This migration adds a small, atomic, DB-backed limiter that every instance shares:
--
--   rate_limit_hit(key, limit, window_seconds) -> boolean allowed
--
-- Fixed-window counters in rate_limit_counters. SECURITY DEFINER so it can write the
-- counters without granting table access; the only caller-supplied input is a key that
-- the SERVER derives from the authenticated user id or client IP, never from a request
-- body. Old windows are pruned opportunistically.
--
-- The app calls it through src/lib/rate-limit.ts rateLimitShared() and falls back to the
-- in-memory limiter only if the RPC is unavailable (degraded, never unlimited).

create table if not exists rate_limit_counters (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
create index if not exists rate_limit_window_idx on rate_limit_counters (window_start);
alter table rate_limit_counters enable row level security;
revoke all on rate_limit_counters from anon, authenticated; -- RPC only

create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  lim int := greatest(coalesce(p_limit, 1), 1);
  win int := greatest(coalesce(p_window_seconds, 60), 1);
  bucket timestamptz;
  current_hits int;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 200 then
    raise exception 'invalid rate limit key';
  end if;
  -- Fixed window aligned to the epoch so every instance agrees on the boundary.
  bucket := to_timestamp(floor(extract(epoch from clock_timestamp()) / win) * win);
  insert into rate_limit_counters as c (key, window_start, hits)
    values (p_key, bucket, 1)
    on conflict (key, window_start) do update set hits = c.hits + 1
    returning hits into current_hits;
  -- Opportunistic pruning: cheap, bounded, and only every so often.
  if random() < 0.01 then
    delete from rate_limit_counters where window_start < now() - interval '1 hour';
  end if;
  return current_hits <= lim;
end $$;

revoke execute on function rate_limit_hit(text, int, int) from public, anon;
grant execute on function rate_limit_hit(text, int, int) to authenticated, service_role;
