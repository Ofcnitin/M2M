-- 0044: update the legal drafts with the operator/contact disclosure.
-- Keep draft status until qualified counsel reviews the language and any address obligations.
insert into legal_policy_versions (kind, version, effective_at, review_status) values
  ('terms', '2026-12-14.1', now(), 'draft'),
  ('privacy', '2026-12-14.1', now(), 'draft'),
  ('guidelines', '2026-12-14.1', now(), 'draft')
on conflict (kind, version) do nothing;
