-- 0029 — Database-enforced abuse limits for the writes that browsers perform DIRECTLY through PostgREST
-- (comments, reports). A route-level limiter cannot cover them, so the limits live in triggers and apply no
-- matter which client calls Supabase. Counts use the existing rows (no extra table). Violations raise
-- SQLSTATE 54000 with a stable message the UI can show.
create index if not exists comments_user_created_idx on comments (user_id, created_at desc);
create index if not exists reports_reporter_created_idx on reports (reporter_id, created_at desc);

create or replace function enforce_comment_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if (select count(*) from comments where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from comments where user_id = new.user_id and created_at > now() - interval '1 day') >= 200 then
    raise exception 'rate limit exceeded: too many comments, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists comments_rate on comments;
create trigger comments_rate before insert on comments for each row execute function enforce_comment_rate();

create or replace function enforce_report_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or new.reporter_id is null then return new; end if;
  if exists (select 1 from reports where reporter_id = new.reporter_id and target_type = new.target_type
             and target_id = new.target_id and created_at > now() - interval '1 day') then
    raise exception 'rate limit exceeded: you already reported this recently' using errcode = '54000';
  end if;
  if (select count(*) from reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 10
     or (select count(*) from reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate limit exceeded: too many reports, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists reports_rate on reports;
create trigger reports_rate before insert on reports for each row execute function enforce_report_rate();

-- Bound free-text report fields (NOT VALID: existing rows are not re-checked, new rows are).
alter table reports drop constraint if exists reports_reason_len;
alter table reports add constraint reports_reason_len check (char_length(reason) between 1 and 200) not valid;
alter table reports drop constraint if exists reports_description_len;
alter table reports add constraint reports_description_len check (description is null or char_length(description) <= 2000) not valid;
