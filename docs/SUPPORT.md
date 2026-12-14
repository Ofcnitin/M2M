# Support Bubble, tickets and AI assistant

Status: **implemented in source, not executed end to end** (no Postgres, no `node_modules`, no Groq key in the build sandbox).

## Support Bubble (priority 2)
- `src/components/support/SupportBubble.tsx`, mounted in `app/layout.tsx`; footer "Help & Support" opens it from anywhere (it is hidden on `/read/*` so it never floats over the reader).
- Views: Help Center home (AI Assistant / Human Support / My tickets), 12 categories, new ticket (subject, description, attachments with real upload progress), ticket list, thread (replies, attachments, close), AI chat.
- State (open view, drafts, selected ticket, AI conversation) survives navigation and reloads via `sessionStorage`. Minimize = the "—" button or Esc. `role="dialog"`, `aria-live` status region, labelled controls; safe-area aware bottom sheet on phones.
- Signed-out users see a sign-in prompt for tickets and the AI (rate limits need an identity).
- User-visible updates: unread dot on the bubble and on each ticket (polled every 60 s / 15 s while open). There is no push/email/notification-bell integration yet.

## Tickets (`0033_support_tickets.sql`)
- Tables `support_tickets`, `support_messages` (with staff-only internal notes), `support_attachments`, `support_events`. RLS: owner or `is_staff()` can read; **no client writes**, everything goes through SECURITY DEFINER RPCs (`create_support_ticket`, `add_support_reply`, `close_support_ticket`, `staff_reply_support`, `staff_set_support_status`, `register_support_attachment`, …).
- Statuses Open / In Progress / Waiting for User / Resolved / Closed; a user reply reopens Waiting/Resolved; closed tickets take no replies. Limits: 5 tickets/hour, 20/day, 10 open, 30 replies/hour, 5 files per message, 25 per ticket.
- Attachments: JPEG/PNG/WebP/PDF/text up to 10 MB, **private bucket** `restricted/support/<ticket>/…`; the server verifies size and magic bytes after upload (deleting invalid objects); downloads are 60-second signed URLs behind an RLS check; non-images are forced to download.
- Staff dashboard: `/admin/support` (search by subject or ticket id, filter by category/status, unread first) and `/admin/support/[id]` (thread incl. internal notes, attachments, user summary, other tickets by the user, status history, reply + status). **Moved in priority 4** to the admin portal (`/support`, `/support/[id]`, `/support/attachment/[id]`), gated by `requirePortal('support.read'|'support.reply')` (login + MFA + RBAC) plus the RPC/RLS checks (`is_support_staff()`, `admin_has('support.reply')`). See docs/ADMIN_PORTAL.md.

## AI assistant (`0034_support_ai.sql`, `src/lib/support-ai/*`, `POST /api/support/ai`)
Six layers: (1) strict system prompt, (2) default-deny input classifier (injection, private-data, privileged-action, human, greeting, off-topic), (3) keyword KB retrieval, (4) output validation (prompt leaks, secrets, URLs, code, unknown paths, ungrounded feature claims), (5) fixed refusal text, (6) human escalation with a redacted pre-filled ticket draft.
- The model is **never called** unless the message is in scope AND the KB has a verified match; otherwise a canned reply is returned.
- Server-side only: `GROQ_API_KEY`, 12 s timeout, temperature 0.2, ≤300 tokens. History is loaded from the DB (RLS), never trusted from the client. Emails, card-like numbers, passwords, tokens and phones are redacted before the model call and before storage.
- Per-user limits: 8 messages/minute (shared rate limiter) and `SUPPORT_AI_DAILY_LIMIT` per 24 h. Failures (timeout, 429, 5xx, missing key, kill switch) return a ticket offer. Replies are validated whole, then streamed to the client as SSE in small chunks (so nothing unvalidated is ever displayed).
- The AI cannot perform any action: it has no tool access and its only write is its own conversation log.
- KB (`kb.ts`) was written from this repository's real behaviour. Entries marked NOT AVAILABLE: ZIP/PDF import, payments/subscriptions, self-service account deletion/export. **Update the KB in the same change whenever a feature ships** (e.g. ZIP/PDF in priority 5, password reset).
- Retention: `purge_support_ai(days)` (service role) for a scheduled job.

## Verification status
- Unit tests (sandbox, Node type stripping): `support.test.ts` 5/5, `support-ai.test.ts` 17/17 including a 57-prompt refusal set (injection 14, private data 9, privileged 7, off-topic 27) = 57/57 refused and 25/25 in-scope questions passed. **Caveat:** the prompt set was used to tune the rules, so this is a regression set, not an independent measurement; real refusal consistency for the LLM layer must be measured with a live Groq key and fresh prompts.
- NOT executed: SQL tests (`supabase/tests/0033_support_tickets.sql`), typecheck, lint, build, browser/e2e, mobile and screen-reader checks, any call to Groq or R2.
