-- 0042: publish the expanded Terms & Conditions draft.
-- Existing users must accept the updated version. Keep review_status=draft until counsel signs off.
insert into legal_policy_versions (kind, version, effective_at, review_status)
values ('terms', '2026-12-14', '2026-12-14 00:00:00+00', 'draft')
on conflict (kind, version) do nothing;
