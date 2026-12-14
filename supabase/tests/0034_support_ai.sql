-- Regression for 0034 (AI support persistence) and the 0037 grant fix for purge_support_ai. Run via `npm run test:db`.
-- NOT YET EXECUTED by the author (written without a Postgres). One transaction, rolled back.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003401','ai1@t', jsonb_build_object('username','ai_user_a','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003402','ai2@t', jsonb_build_object('username','ai_user_b','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003403','ai3@t', jsonb_build_object('username','ai_staff','date_of_birth','1990-01-01'));
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003403';

-- user A records exchanges
insert into policy_acceptances (user_id, kind, version)
  select p.id, k.kind, current_policy_version(k.kind)
  from profiles p cross join unnest(array['terms','privacy','guidelines']) as k(kind)
  on conflict (user_id, kind, version) do nothing;set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003401","role":"authenticated"}', true);
create temp table _c as select ai_support_record(null, 'How do I upload a chapter?', 'Open Creator Studio and press Add chapter.', 'answered') as id;
select pg_temp.ok((select count(*) from support_ai_conversations) = 1, 'conversation created');
select pg_temp.ok((select count(*) from support_ai_messages) = 2, 'user + assistant messages stored');
select pg_temp.ok((select count(*) from support_ai_messages where role = 'assistant' and outcome = 'answered') = 1, 'outcome stored on the assistant row only');
select pg_temp.ok(ai_support_record((select id from _c), 'And covers?', 'Covers are set on the series page.', 'answered') = (select id from _c), 'existing own conversation is reused');
select pg_temp.ok((select count(*) from support_ai_messages) = 4, 'four messages after the second exchange');
select pg_temp.ok(ai_support_usage() = 2, 'usage counts user messages only');

-- validation
select pg_temp.ok(pg_temp.raises($q$select ai_support_record(null, 'hi', 'hello', 'bogus_outcome')$q$), 'unknown outcome rejected');
select pg_temp.ok(pg_temp.raises($q$select ai_support_record(null, '', 'hello', 'answered')$q$), 'empty user message rejected');
select ai_support_record((select id from _c), repeat('x', 5000), repeat('y', 5000), 'answered');
select pg_temp.ok((select max(char_length(content)) from support_ai_messages) = 4000, 'long text truncated to 4000 characters');

-- clients cannot write the tables directly
select pg_temp.ok(pg_temp.raises($q$insert into support_ai_conversations (user_id) values ('00000000-0000-0000-0000-000000003401')$q$), 'no direct conversation insert');
select pg_temp.ok(pg_temp.raises($q$insert into support_ai_messages (conversation_id, role, content) select id, 'user', 'x' from support_ai_conversations limit 1$q$), 'no direct message insert');
select pg_temp.ok(pg_temp.raises($q$update support_ai_messages set content = 'edited'$q$), 'no direct message update');
select pg_temp.ok(pg_temp.raises($q$delete from support_ai_messages$q$), 'no direct message delete');

-- user B: sees nothing of A, cannot write into A's conversation
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003402","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from support_ai_conversations) = 0 and (select count(*) from support_ai_messages) = 0, 'other user sees nothing');
select pg_temp.ok(ai_support_usage() = 0, 'other user usage is zero');
create temp table _cb as select ai_support_record((select id from _c), 'intruder', 'reply', 'answered') as id;
select pg_temp.ok((select id from _cb) <> (select id from _c), 'foreign conversation id starts a new conversation');
select pg_temp.ok((select count(*) from support_ai_messages) = 2, 'B sees only B''s own two messages');

-- signed-out caller
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select pg_temp.ok(pg_temp.raises($q$select ai_support_record(null, 'hi', 'hello', 'answered')$q$), 'sign-in required to record');

-- A's conversation was not touched by B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003401","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from support_ai_messages where conversation_id = (select id from _c)) = 6, 'A conversation unchanged by B (4 + 2 from the long exchange)');

-- staff (aal2) can read everything; the same account without aal2 cannot
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003403","role":"authenticated","aal":"aal2"}', true);
select pg_temp.ok((select count(*) from support_ai_conversations) = 2, 'staff reads both conversations');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003403","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from support_ai_conversations) = 0, 'staff without aal2 reads nothing');

-- anon: no table access, no RPC access
reset role; set local role anon;
select pg_temp.ok(pg_temp.raises($q$select * from support_ai_conversations$q$), 'anon cannot read conversations');
select pg_temp.ok(pg_temp.raises($q$select ai_support_record(null,'hi','hello','answered')$q$), 'anon cannot record');
reset role;

-- purge_support_ai: service role only (0037), honours the 7-day floor, cascades messages
select pg_temp.ok(not has_function_privilege('authenticated', 'purge_support_ai(int)', 'execute'), 'authenticated cannot execute purge');
select pg_temp.ok(not has_function_privilege('anon', 'purge_support_ai(int)', 'execute'), 'anon cannot execute purge');
select pg_temp.ok(has_function_privilege('service_role', 'purge_support_ai(int)', 'execute'), 'service_role can execute purge');
update support_ai_conversations set updated_at = now() - interval '3 days' where id = (select id from _c);
update support_ai_conversations set updated_at = now() - interval '200 days' where id = (select id from _cb);
set local role service_role;
select pg_temp.ok(purge_support_ai(1) = 1, 'purge(1) clamps to 7 days: only the 200-day-old conversation goes');
reset role;
select pg_temp.ok((select count(*) from support_ai_conversations) = 1, 'one conversation left');
select pg_temp.ok(not exists (select 1 from support_ai_messages where conversation_id = (select id from _cb)), 'its messages were deleted with it');
rollback;
