-- 0039 — Appearance: accent colour and app-name style, synced with the other preferences (user_preferences, 0036).
-- Forward-only. Deploy this BEFORE the application version that reads the two columns.
--   accent:     NULL = the default light blue, otherwise a lowercase "#rrggbb" (the client normalises case and 3-digit shorthand).
--   brand_font: NULL = plain text, otherwise the id of one of the bundled app-name styles ('1'..'6').
-- Row security, grants and the updated_at trigger from 0036 already cover new columns: a user reads and writes only their own row.

alter table user_preferences
  add column accent text check (accent is null or accent ~ '^#[0-9a-f]{6}$'),
  add column brand_font text check (brand_font is null or brand_font in ('1','2','3','4','5','6'));
