-- 0034 — AI support assistant persistence (forward-only, additive). NOT YET EXECUTED: written without a local Postgres.
-- Stores REDACTED text only (emails, card-like numbers, passwords and tokens are stripped by the server before this point).
-- The assistant has no write access to anything else: it cannot touch tickets, profiles, roles or moderation.

create table support_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_ai_conversations_user_idx on support_ai_conversations (user_id, updated_at desc);

create table support_ai_messages (
  id bigserial primary key,
  conversation_id uuid not null references support_ai_conversations on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) between 1 and 4000),
  outcome text check (outcome in ('answered','refused','injection','private_data','privileged','human','greeting','no_kb','unavailable','blocked_output')),
  created_at timestamptz not null default now()
);
create index support_ai_messages_conv_idx on support_ai_messages (conversation_id, id);
create index support_ai_messages_created_idx on support_ai_messages (created_at);

alter table support_ai_conversations enable row level security;
alter table support_ai_messages enable row level security;
create policy support_ai_conv_read on support_ai_conversations for select using (user_id = auth.uid() or is_support_staff());
create policy support_ai_msg_read on support_ai_messages for select using (
  exists (select 1 from support_ai_conversations c where c.id = conversation_id and (c.user_id = auth.uid() or is_support_staff())));
revoke insert, update, delete on support_ai_conversations, support_ai_messages from anon, authenticated;
revoke all on support_ai_conversations, support_ai_messages from anon;
grant select on support_ai_conversations, support_ai_messages to authenticated;

-- Records one exchange. A missing/foreign conversation id starts a new conversation (never writes into someone else's).
create or replace function ai_support_record(p_conversation uuid, p_user text, p_assistant text, p_outcome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cid uuid;
begin
  if uid is null then raise exception 'sign in required' using errcode = '28000'; end if;
  select id into cid from support_ai_conversations where id = p_conversation and user_id = uid;
  if cid is null then insert into support_ai_conversations (user_id) values (uid) returning id into cid; end if;
  insert into support_ai_messages (conversation_id, role, content) values (cid, 'user', left(p_user, 4000));
  insert into support_ai_messages (conversation_id, role, content, outcome) values (cid, 'assistant', left(p_assistant, 4000), p_outcome);
  update support_ai_conversations set updated_at = now() where id = cid;
  return cid;
end $$;

-- User messages in the last 24 h (the route enforces the daily limit from SUPPORT_AI_DAILY_LIMIT).
create or replace function ai_support_usage() returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from support_ai_messages m join support_ai_conversations c on c.id = m.conversation_id
  where c.user_id = auth.uid() and m.role = 'user' and m.created_at > now() - interval '24 hours' $$;

-- Retention: run from a scheduled job as service_role.
create or replace function purge_support_ai(p_days int default 90) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from support_ai_conversations where updated_at < now() - make_interval(days => greatest(p_days, 7));
  get diagnostics n = row_count; return n;
end $$;

revoke execute on function ai_support_record(uuid, text, text, text), ai_support_usage(), purge_support_ai(int) from public, anon;
grant execute on function ai_support_record(uuid, text, text, text), ai_support_usage() to authenticated, service_role;
grant execute on function purge_support_ai(int) to service_role;
