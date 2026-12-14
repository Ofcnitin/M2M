-- 0045: Keep mature-content preferences private.
-- 0025 accidentally exposed show_mature_content to anon.
-- Revoke the direct REST read; preference access must use
-- an authenticated, owner-scoped settings path.
REVOKE SELECT (show_mature_content)
ON TABLE public.profiles
FROM anon, authenticated;
