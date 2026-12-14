-- 0033 — Support tickets (forward-only, additive). NOT YET EXECUTED: written without a local Postgres.
-- Support staff = is_support_staff() (defined here as is_support_staff(); migration 0035 re-points it to the admin-portal RBAC permission support.read). The separate admin portal (priority 4) will re-point authorization;
-- every staff action below is already enforced in the database, never only in the UI.
-- Attachments live in the PRIVATE bucket under restricted/support/<ticket>/<uuid>.<ext>; there are no public URLs.

create or replace function is_support_staff() returns boolean language sql stable security definer set search_path = public as $$ select is_staff() $$;
revoke execute on function is_support_staff() from public, anon;
grant execute on function is_support_staff() to authenticated;

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  category text not null check (category in ('account_login','profile','reading','creator_tools','publishing','image_uploads','zip_uploads','pdf_uploads','payments','content_reporting','technical','other')),
  subject text not null check (char_length(subject) between 3 and 120),
  status text not null default 'open' check (status in ('open','in_progress','waiting_for_user','resolved','closed')),
  assigned_to uuid references profiles on delete set null,
  user_unread boolean not null default false,
  staff_unread boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index support_tickets_user_idx on support_tickets (user_id, updated_at desc);
create index support_tickets_status_idx on support_tickets (status, updated_at desc);
create index support_tickets_category_idx on support_tickets (category, status);

create table support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets on delete cascade,
  author_id uuid references profiles on delete set null,
  author_kind text not null check (author_kind in ('user','staff')),
  body text not null check (char_length(body) between 1 and 5000),
  internal boolean not null default false,          -- staff-only note, never visible to the user
  created_at timestamptz not null default now(),
  check (not internal or author_kind = 'staff')
);
create index support_messages_ticket_idx on support_messages (ticket_id, created_at);

create table support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets on delete cascade,
  message_id uuid not null references support_messages on delete cascade,
  uploader_id uuid references profiles on delete set null,
  storage_key text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 120),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf','text/plain')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create index support_attachments_ticket_idx on support_attachments (ticket_id);
create index support_attachments_message_idx on support_attachments (message_id);

create table support_events (
  id bigserial primary key,
  ticket_id uuid not null references support_tickets on delete cascade,
  actor_id uuid references profiles on delete set null,
  event text not null,
  detail jsonb not null default '{}',
  user_visible boolean not null default true,
  created_at timestamptz not null default now()
);
create index support_events_ticket_idx on support_events (ticket_id, created_at);

alter table support_tickets enable row level security;
alter table support_messages enable row level security;
alter table support_attachments enable row level security;
alter table support_events enable row level security;

create policy support_tickets_read on support_tickets for select using (user_id = auth.uid() or is_support_staff());
create policy support_messages_read on support_messages for select using (
  is_support_staff() or (not internal and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid())));
create policy support_attachments_read on support_attachments for select using (
  is_support_staff() or exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid()));
create policy support_events_read on support_events for select using (
  is_support_staff() or (user_visible and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid())));
-- No insert/update/delete policies: every write goes through the SECURITY DEFINER functions below.
revoke insert, update, delete on support_tickets, support_messages, support_attachments, support_events from anon, authenticated;
revoke all on support_tickets, support_messages, support_attachments, support_events from anon;
grant select on support_tickets, support_messages, support_attachments, support_events to authenticated;
grant usage, select on sequence support_events_id_seq to authenticated;

create or replace function support_log(p_ticket uuid, p_actor uuid, p_event text, p_detail jsonb, p_visible boolean default true) returns void
language sql security definer set search_path = public as $$
  insert into support_events (ticket_id, actor_id, event, detail, user_visible) values (p_ticket, p_actor, p_event, coalesce(p_detail, '{}'), p_visible) $$;
revoke execute on function support_log(uuid, uuid, text, jsonb, boolean) from public, anon, authenticated;

create or replace function create_support_ticket(p_category text, p_subject text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); tid uuid; mid uuid; subj text := btrim(regexp_replace(coalesce(p_subject, ''), '\s+', ' ', 'g')); body text := btrim(coalesce(p_body, ''));
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  if char_length(subj) not between 3 and 120 then raise exception 'subject must be 3-120 characters' using errcode = '22023'; end if;
  if char_length(body) not between 10 and 5000 then raise exception 'description must be 10-5000 characters' using errcode = '22023'; end if;
  if (select count(*) from support_tickets where user_id = uid and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from support_tickets where user_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate limit exceeded: too many tickets, try again later' using errcode = '54000';
  end if;
  if (select count(*) from support_tickets where user_id = uid and status <> 'closed') >= 10 then
    raise exception 'too many open tickets: close or resolve one first' using errcode = '54000';
  end if;
  insert into support_tickets (user_id, category, subject) values (uid, p_category, subj) returning id into tid;   -- category check rejects unknown values
  insert into support_messages (ticket_id, author_id, author_kind, body) values (tid, uid, 'user', body) returning id into mid;
  perform support_log(tid, uid, 'created', jsonb_build_object('category', p_category));
  return tid;
end $$;

-- Returns the new message id so attachments can be registered against it.
create or replace function add_support_reply(p_ticket uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t support_tickets%rowtype; mid uuid; body text := btrim(coalesce(p_body, ''));
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  select * into t from support_tickets where id = p_ticket and user_id = uid for update;
  if not found then raise exception 'ticket not found' using errcode = 'P0002'; end if;
  if t.status = 'closed' then raise exception 'ticket is closed' using errcode = '22023'; end if;
  if char_length(body) not between 1 and 5000 then raise exception 'reply must be 1-5000 characters' using errcode = '22023'; end if;
  if (select count(*) from support_messages where author_id = uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate limit exceeded: too many replies, try again later' using errcode = '54000';
  end if;
  insert into support_messages (ticket_id, author_id, author_kind, body) values (p_ticket, uid, 'user', body) returning id into mid;
  update support_tickets set updated_at = now(), staff_unread = true, user_unread = false,
    status = case when status in ('waiting_for_user','resolved') then 'open' else status end, closed_at = null where id = p_ticket;
  if t.status in ('waiting_for_user','resolved') then perform support_log(p_ticket, uid, 'status', jsonb_build_object('from', t.status, 'to', 'open')); end if;
  perform support_log(p_ticket, uid, 'user_reply', '{}');
  return mid;
end $$;

create or replace function close_support_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); old text;
begin
  select status into old from support_tickets where id = p_ticket and user_id = uid for update;
  if not found then raise exception 'ticket not found' using errcode = 'P0002'; end if;
  if old = 'closed' then return; end if;
  update support_tickets set status = 'closed', closed_at = now(), updated_at = now(), staff_unread = true where id = p_ticket;
  perform support_log(p_ticket, uid, 'status', jsonb_build_object('from', old, 'to', 'closed', 'by', 'user'));
end $$;

create or replace function mark_support_ticket_read(p_ticket uuid) returns void
language sql security definer set search_path = public as $$
  update support_tickets set user_unread = false where id = p_ticket and user_id = auth.uid() and user_unread $$;

create or replace function support_unread_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from support_tickets where user_id = auth.uid() and user_unread $$;

create or replace function staff_reply_support(p_ticket uuid, p_body text, p_internal boolean default false, p_status text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t support_tickets%rowtype; mid uuid; body text := btrim(coalesce(p_body, '')); newst text;
begin
  if uid is null or not coalesce(admin_has('support.reply'), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into t from support_tickets where id = p_ticket for update;
  if not found then raise exception 'ticket not found' using errcode = 'P0002'; end if;
  if char_length(body) not between 1 and 5000 then raise exception 'reply must be 1-5000 characters' using errcode = '22023'; end if;
  if p_status is not null and p_status not in ('open','in_progress','waiting_for_user','resolved','closed') then raise exception 'invalid status' using errcode = '22023'; end if;
  insert into support_messages (ticket_id, author_id, author_kind, body, internal) values (p_ticket, uid, 'staff', body, coalesce(p_internal, false)) returning id into mid;
  newst := coalesce(p_status, case when not coalesce(p_internal, false) and t.status = 'open' then 'in_progress' else t.status end);
  update support_tickets set updated_at = now(), staff_unread = false, user_unread = user_unread or not coalesce(p_internal, false),
    assigned_to = coalesce(assigned_to, uid), status = newst, closed_at = case when newst = 'closed' then coalesce(closed_at, now()) else null end where id = p_ticket;
  perform support_log(p_ticket, uid, case when coalesce(p_internal, false) then 'internal_note' else 'staff_reply' end, '{}', not coalesce(p_internal, false));
  if newst <> t.status then perform support_log(p_ticket, uid, 'status', jsonb_build_object('from', t.status, 'to', newst)); end if;
  return mid;
end $$;

create or replace function staff_set_support_status(p_ticket uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); old text;
begin
  if uid is null or not coalesce(admin_has('support.reply'), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('open','in_progress','waiting_for_user','resolved','closed') then raise exception 'invalid status' using errcode = '22023'; end if;
  select status into old from support_tickets where id = p_ticket for update;
  if not found then raise exception 'ticket not found' using errcode = 'P0002'; end if;
  if old = p_status then return; end if;
  update support_tickets set status = p_status, updated_at = now(), user_unread = true, staff_unread = false, assigned_to = coalesce(assigned_to, uid),
    closed_at = case when p_status = 'closed' then now() else null end where id = p_ticket;
  perform support_log(p_ticket, uid, 'status', jsonb_build_object('from', old, 'to', p_status));
end $$;

create or replace function staff_mark_support_read(p_ticket uuid) returns void
language sql security definer set search_path = public as $$
  update support_tickets set staff_unread = false where id = p_ticket and staff_unread and is_support_staff() $$;

-- Attachments: the key must sit under this ticket's private prefix; owner (own messages) or staff only.
create or replace function register_support_attachment(p_ticket uuid, p_message uuid, p_key text, p_name text, p_type text, p_size bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t support_tickets%rowtype; m support_messages%rowtype; aid uuid; staff boolean := coalesce(is_support_staff(), false);
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  select * into t from support_tickets where id = p_ticket;
  if not found or (t.user_id <> uid and not staff) then raise exception 'ticket not found' using errcode = 'P0002'; end if;
  if t.status = 'closed' and not staff then raise exception 'ticket is closed' using errcode = '22023'; end if;
  select * into m from support_messages where id = p_message and ticket_id = p_ticket and author_id = uid;
  if not found then raise exception 'message not found' using errcode = 'P0002'; end if;
  if p_key !~ ('^restricted/support/' || p_ticket || '/[0-9a-f-]{36}\.(jpg|png|webp|pdf|txt)$') then raise exception 'invalid attachment key' using errcode = '22023'; end if;
  if (select count(*) from support_attachments where message_id = p_message) >= 5 or (select count(*) from support_attachments where ticket_id = p_ticket) >= 25 then
    raise exception 'attachment limit reached' using errcode = '54000';
  end if;
  insert into support_attachments (ticket_id, message_id, uploader_id, storage_key, file_name, mime_type, size_bytes)
    values (p_ticket, p_message, uid, p_key, left(regexp_replace(coalesce(p_name, 'file'), '[\r\n\\/]', '_', 'g'), 120), p_type, p_size) returning id into aid;
  perform support_log(p_ticket, uid, 'attachment', jsonb_build_object('name', p_name), not m.internal);
  return aid;
end $$;

revoke execute on function create_support_ticket(text, text, text), add_support_reply(uuid, text), close_support_ticket(uuid), mark_support_ticket_read(uuid), support_unread_count(),
  staff_reply_support(uuid, text, boolean, text), staff_set_support_status(uuid, text), staff_mark_support_read(uuid), register_support_attachment(uuid, uuid, text, text, text, bigint) from public, anon;
grant execute on function create_support_ticket(text, text, text), add_support_reply(uuid, text), close_support_ticket(uuid), mark_support_ticket_read(uuid), support_unread_count(),
  staff_reply_support(uuid, text, boolean, text), staff_set_support_status(uuid, text), staff_mark_support_read(uuid), register_support_attachment(uuid, uuid, text, text, text, bigint) to authenticated, service_role;
