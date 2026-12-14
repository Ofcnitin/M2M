-- 0041 — Support attachments follow the visibility of their message (forward-only).
-- BUG: support_attachments_read (0033) let the ticket OWNER read every attachment row of their ticket, including attachments that staff
--      added to an INTERNAL note: file name, storage key and id were one /rest/v1/support_attachments?select=* away, and the download route
--      (/api/support/attachment/[id]) trusts this policy, so the file itself was reachable too.
-- FIX: an owner sees an attachment only when its message is visible to them (not internal). Staff still see everything.
-- support_messages_read already hides internal notes from owners; this makes the attachment rule consistent with it.

drop policy if exists support_attachments_read on support_attachments;
create policy support_attachments_read on support_attachments for select using (
  is_support_staff() or exists (
    select 1 from support_messages m join support_tickets t on t.id = m.ticket_id
    where m.id = support_attachments.message_id and not m.internal and t.user_id = auth.uid()));
