-- 0030 — Narrow the duplicate-report rule from 0029. A reader may legitimately file a second report on the same
-- target for a DIFFERENT reason (e.g. 'spam' then 'copyright'); only an identical (target, reason) repeat within a day
-- is rejected. The hourly (10) and daily (50) per-user caps from 0029 still bound total volume.
create or replace function enforce_report_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or new.reporter_id is null then return new; end if;
  if exists (select 1 from reports where reporter_id = new.reporter_id and target_type = new.target_type
             and target_id = new.target_id and reason = new.reason and created_at > now() - interval '1 day') then
    raise exception 'rate limit exceeded: you already reported this for that reason recently' using errcode = '54000';
  end if;
  if (select count(*) from reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 10
     or (select count(*) from reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate limit exceeded: too many reports, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
