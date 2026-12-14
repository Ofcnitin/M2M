-- Regression for 0033 (support tickets). NOT YET EXECUTED: written without a local Postgres. Run via `npm run test:db`.
begin;
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $$;
create or replace function pg_temp.raises(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;

insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000003301','s1@t', jsonb_build_object('username','sup_user_a','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003302','s2@t', jsonb_build_object('username','sup_user_b','date_of_birth','1990-01-01')),
  ('00000000-0000-0000-0000-000000003303','s3@t', jsonb_build_object('username','sup_staff','date_of_birth','1990-01-01'));
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000003303';

insert into policy_acceptances (user_id, kind, version)
  select p.id, k.kind, current_policy_version(k.kind)
  from profiles p cross join unnest(array['terms','privacy','guidelines']) as k(kind)
  on conflict (user_id, kind, version) do nothing;set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003301","role":"authenticated"}', true);

-- creation + validation
select pg_temp.ok(pg_temp.raises($q$select create_support_ticket('nope','Subject here','long enough description')$q$), 'unknown category rejected');
select pg_temp.ok(pg_temp.raises($q$select create_support_ticket('reading','ab','long enough description')$q$), 'short subject rejected');
select pg_temp.ok(pg_temp.raises($q$select create_support_ticket('reading','Subject here','short')$q$), 'short description rejected');
create temp table _t as select create_support_ticket('reading','Pages will not load','The reader shows blank pages on chapter 3.') as id;
select pg_temp.ok((select count(*) from support_tickets) = 1 and (select status from support_tickets) = 'open', 'ticket open');
select pg_temp.ok((select count(*) from support_messages) = 1, 'first message stored');

-- clients cannot write tables directly or change status
select pg_temp.ok(pg_temp.raises($q$insert into support_tickets (user_id,category,subject) values ('00000000-0000-0000-0000-000000003301','other','direct insert')$q$), 'no direct ticket insert');
select pg_temp.ok(pg_temp.raises($q$update support_tickets set status = 'resolved'$q$), 'no direct status update');
select pg_temp.ok(pg_temp.raises($q$delete from support_messages$q$), 'no direct delete');
select pg_temp.ok(pg_temp.raises($q$select staff_set_support_status((select id from _t),'resolved')$q$), 'user cannot use staff status RPC');
select pg_temp.ok(pg_temp.raises($q$select staff_reply_support((select id from _t),'hi')$q$), 'user cannot use staff reply RPC');

-- another user sees nothing and cannot act
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003302","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from support_tickets) = 0 and (select count(*) from support_messages) = 0, 'other user sees nothing');
select pg_temp.ok(pg_temp.raises($q$select add_support_reply((select id from _t),'intruder')$q$), 'other user cannot reply');
select pg_temp.ok(pg_temp.raises($q$select close_support_ticket((select id from _t))$q$), 'other user cannot close');

-- staff reply, internal note, status
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003303","role":"authenticated","aal":"aal2"}', true);
select pg_temp.ok((select count(*) from support_tickets) = 1, 'staff sees the ticket');
select staff_reply_support((select id from _t), 'Looking into it');
select pg_temp.ok((select status from support_tickets) = 'in_progress', 'staff reply moves open -> in_progress');
select staff_reply_support((select id from _t), 'private: user is on a flagged IP', true);
select staff_set_support_status((select id from _t), 'waiting_for_user');

-- owner sees reply but NOT the internal note; unread flag set
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000003301","role":"authenticated"}', true);
select pg_temp.ok((select count(*) from support_messages) = 2, 'user sees own message + public staff reply only');
select pg_temp.ok(not exists (select 1 from support_messages where internal), 'internal note hidden from user');
select pg_temp.ok(support_unread_count() = 1, 'unread count = 1');
select mark_support_ticket_read((select id from _t));
select pg_temp.ok(support_unread_count() = 0, 'unread cleared');
select pg_temp.ok(not exists (select 1 from support_events where event = 'internal_note'), 'internal-note events hidden from user');

-- user reply reopens a waiting ticket
select add_support_reply((select id from _t), 'Still broken after refresh.');
select pg_temp.ok((select status from support_tickets) = 'open', 'user reply reopens waiting ticket');

-- attachments: key must be bound to this ticket; bad types/sizes rejected
create temp table _m as select id from support_messages where author_kind = 'user' order by created_at desc limit 1;
select pg_temp.ok(pg_temp.raises(format($q$select register_support_attachment(%L,%L,%L,'a.png','image/png',100)$q$, (select id from _t), (select id from _m), 'restricted/support/00000000-0000-0000-0000-000000000000/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png')), 'foreign-ticket key rejected');
select pg_temp.ok(pg_temp.raises(format($q$select register_support_attachment(%L,%L,%L,'a.png','image/png',100)$q$, (select id from _t), (select id from _m), 'support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png')), 'public-style key rejected');
select pg_temp.ok(pg_temp.raises(format($q$select register_support_attachment(%L,%L,%L,'a.exe','application/x-msdownload',100)$q$, (select id from _t), (select id from _m), 'restricted/support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png')), 'bad mime rejected');
select register_support_attachment((select id from _t), (select id from _m), 'restricted/support/' || (select id from _t) || '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png', 'shot.png', 'image/png', 1000);
select pg_temp.ok((select count(*) from support_attachments) = 1, 'attachment registered');

-- close, then no more replies
select close_support_ticket((select id from _t));
select pg_temp.ok((select status from support_tickets) = 'closed', 'owner closed ticket');
select pg_temp.ok(pg_temp.raises($q$select add_support_reply((select id from _t),'after close')$q$), 'cannot reply to closed ticket');

-- anonymous callers get nothing
reset role; set local role anon;
select pg_temp.ok(pg_temp.raises($q$select * from support_tickets$q$), 'anon cannot read tickets');
select pg_temp.ok(pg_temp.raises($q$select create_support_ticket('other','Anon subject','anonymous description')$q$), 'anon cannot create');
rollback;
