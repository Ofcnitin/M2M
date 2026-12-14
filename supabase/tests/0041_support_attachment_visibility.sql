-- 0041: an attachment is exactly as visible as the message it belongs to. Attachments on internal staff notes never reach the ticket owner.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'reset role';
  insert into policy_acceptances (user_id, kind, version)
    select uid, k.kind, current_policy_version(k.kind) from unnest(array['terms','privacy','guidelines']) as k(kind)
    on conflict (user_id, kind, version) do nothing;
  execute 'set local role authenticated';
end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000004101','o@t','{"username":"att_owner","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000004102','x@t','{"username":"att_other","date_of_birth":"1990-01-01"}'),
  ('00000000-0000-0000-0000-000000004103','s@t','{"username":"att_staff","date_of_birth":"1990-01-01"}');
select admin_provision('00000000-0000-0000-0000-000000004103','support');

select pg_temp.as_user('00000000-0000-0000-0000-000000004101', 'aal1');
create temp table _t as select create_support_ticket('reading','Pages will not load','The reader shows blank pages on chapter 3.') as id;
create temp table _m_owner as select id from support_messages where author_kind = 'user' limit 1;
select register_support_attachment((select id from _t), (select id from _m_owner), 'restricted/support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1.png', 'owner-shot.png', 'image/png', 1000);

-- staff: a public reply with an attachment, and an internal note with an attachment
select pg_temp.as_user('00000000-0000-0000-0000-000000004103');
select staff_reply_support((select id from _t), 'Please try this screenshot of the fix');
create temp table _m_public as select id from support_messages where ticket_id = (select id from _t) and author_kind <> 'user' and not internal order by created_at desc limit 1;
select register_support_attachment((select id from _t), (select id from _m_public), 'restricted/support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2.png', 'public-reply.png', 'image/png', 1000);
select staff_reply_support((select id from _t), 'INTERNAL: user is on a flagged IP, see attached log', true);
create temp table _m_internal as select id from support_messages where ticket_id = (select id from _t) and internal order by created_at desc limit 1;
select register_support_attachment((select id from _t), (select id from _m_internal), 'restricted/support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3.txt', 'internal-log.txt', 'text/plain', 500);
select pg_temp.ok((select count(*) from support_attachments) = 3, 'staff see all three attachments');
create temp table _a_internal as select id from support_attachments where file_name = 'internal-log.txt';

-- the ticket owner sees the attachments of visible messages, and ONLY those
select pg_temp.as_user('00000000-0000-0000-0000-000000004101', 'aal1');
select pg_temp.ok((select count(*) from support_attachments) = 2, 'owner sees exactly 2 attachments (own + public staff reply)');
select pg_temp.ok(not exists (select 1 from support_attachments where file_name = 'internal-log.txt'), 'internal-note attachment is invisible to the owner');
select pg_temp.ok((select count(*) from support_attachments where id = (select id from _a_internal)) = 0, 'cannot fetch the internal attachment by id');
select pg_temp.ok((select count(*) from support_attachments where message_id = (select id from _m_internal)) = 0, 'cannot list attachments by the internal message id');
select pg_temp.ok((select count(*) from support_messages where internal) = 0, 'the internal note itself stays hidden (unchanged behaviour)');
select pg_temp.ok((select count(*) from support_attachments where file_name in ('owner-shot.png','public-reply.png')) = 2, 'owner still sees the visible attachments');

-- nobody else sees any of them
select pg_temp.as_user('00000000-0000-0000-0000-000000004102', 'aal1');
select pg_temp.ok((select count(*) from support_attachments) = 0, 'another user sees no attachments');
reset role; set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(pg_temp.raises($q$select * from support_attachments$q$), 'anon cannot read attachments');
rollback;
