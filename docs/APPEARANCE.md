# Appearance: accent colour and app-name style (Settings → Appearance)

**Accent colour.** 8 presets (light blue is the default) plus any colour typed as a hex code or chosen with the colour picker. One colour is turned into the three variables the stylesheet already uses (`--blue` fills, `--blue2` soft tint, `--accent-ink` text/outlines) for light and for dark, with `src/lib/appearance.ts` keeping text at >= 4.5:1 on the page background and buttons readable under black text (unit-tested over 300+ random colours). Choosing the default blue removes the override, so the original stylesheet blue applies untouched. The grey page surface and shadows are not tinted.

**App name style.** "Plain text" (default) or Style 1-6 for the "M2M" name in the header only. Styles use system font stacks; no third-party font files are shipped. See `public/fonts/brand/FONTS.md`.

**Storage and sync.** localStorage keys `m2m-accent`, `m2m-accent-vars` (derived colours, read by the inline script in `layout.tsx` so there is no flash) and `m2m-brand-font`; for signed-in users also `user_preferences.accent` / `brand_font` (migration `0039`, constrained in the database to `#rrggbb` lowercase and ids 1-6) through the existing preference sync. **Deploy `0039` before the application version that reads the columns.**

**Retiring a style:** delete its `@font-face` and `[data-brand-font="N"]` rules in `src/app/globals.css`, its entry in `BRAND_FONTS`, and its file; users who had it fall back to plain text.

**Checks.** `tests/appearance.test.ts` + `tests/settings-sync.test.ts` (unit), `supabase/tests/0039_appearance_prefs.sql` (database), and `scripts/appearance-browser-check.mjs` (real Chromium against a production build: init script, light/dark/explicit-theme wiring, junk rejection, font loading under the CSP; 18 checks).
