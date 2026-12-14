# M2M baseline report (Phase 1) and audit re-check

Baseline: `M2M_interactive_version_fixed.zip` (Next 15.5, React 19.3, Supabase, Cloudflare R2 + Worker).
Scope of this report: inspection of migrations, routes, docs and tests, plus re-verification of section 10 audit items.
It is **not** a statement that the Master Integration Directive is implemented. Phases 2 to 6 have not been started.

## Inventory
- Migrations: `0001` to `0030` (30 files). Docs previously said `0001`-`0026` (README, DB guide, prelaunch, production deployment) or `0001`-`0024` (runbook).
- Routes: `/`, `/discover`, `/library`, `/login`, `/age`, `/terms`, `/privacy`, `/copyright`, `/notifications`, `/series/[slug]`, `/read/[chapterId]`, `/creator/[slug]`, `/studio/*`, `/admin`, and API routes for age, cover, media, progress, track, uploads (sign, asset, cover, resign), health, live.
- Present for the directive: policy consent audit (`0009`), age assurance (`0015`, `0016`, `0023`), content-rating preferences (`0024`), shared rate limiting (`0026`, `0027`, `0029`).
- Not found in the route inventory (to be confirmed against the schema in Phase 2): central `/settings`, `/u/username` profiles, separate admin portal with MFA, ZIP/PDF/URL/folder upload, first-visit consent gate, support bubble/tickets, Groq assistant.

## Section 10 re-check
| Item | Finding | Status |
| --- | --- | --- |
| A Migration docs | Confirmed outdated in 5 docs | Fixed (now `0001`-`0030`; `0027`-`0030` noted). `FIXES_IMPLEMENTED.md` "0001-0029" is a dated historical record and was left as is |
| B Aura docs | Did not match source | Rewritten against the real wrappers in the previous revision; table lists every control and call site |
| C Homepage copy control | Confirmed missing | Added `AuraCopyLink` to the homepage hero |
| D Aura tests | Confirmed none | Added `tests/aura-controls.test.tsx` (9 tests, no-JS/fallback contracts). Browser behaviour was checked with a throwaway Playwright harness, not committed |
| E Hold fallback busy state | Confirmed: fallback never set busy, so repeats were possible | Fixed with a shared single-flight guard |
| F Aura Button pending | Confirmed missing | Fixed with the same guard; verified two same-tick clicks run the action once |
| G Copy failure feedback | Aura mode set state nobody rendered | Fixed: both modes show a toast on failure; verified visually |
| H Theme sync | Verified in a browser: System follows live OS changes; header toggle and Settings radio stay in sync | Fixed (`/settings`, `lib/theme.ts`) |
| I Bundle loading | 11 bundles load sequentially from the layout | Not changed. Safe options (lazy-load per route, parallel fetch with ordered execution) need measurement first |

## Test results actually executed (sandbox)
- Unit: `tsx --test tests/*.test.ts tests/*.test.tsx`: 86 tests, 85 pass, 1 fail. The failure is `tests/discovery.test.ts`, which cannot import `next` because the sandbox has no project `node_modules`. It is an environment failure, not evidence of a code defect, and it must be re-run with `npm ci`.
- Browser (headless Chromium, software WebGL, throwaway harness): form wrappers, required validation, Enter-to-submit, toggle/radio/tabs, theme toggle, duplicate-action guards, copy-failure toast all passed.
- Not run: `tsc --noEmit` on the full project, `next lint`, `next build`, DB migration suites, worker tests, project Playwright e2e, security tests. Counts for these are therefore unknown.

## Recommended next steps
1. Run `npm ci`, `typecheck`, `lint`, `test`, `test:db`, `build` locally and record real numbers.
2. Phase 2 design review of the schema (profiles, preferences, notifications, consent) before any migration is written.
3. Build order by risk: consent gate and settings, then universal profiles, then ZIP/PDF upload, then admin portal with MFA, then support and Groq.

## Progress after baseline
- `/settings` built (see `docs/SETTINGS.md`): profile text, appearance (System/Light/Dark), reading, notifications, content, sign-out-others, accessibility. 10 new unit tests (`tests/settings.test.ts`); browser-verified theme following, persistence and reduced motion.
- Unit suite after this slice: 96 tests, 95 pass; the single failure is still `discovery.test.ts` (missing `next` in the sandbox).
- Consent gate built (see `docs/LEGAL_CONSENT.md`): migration `0031`, `/welcome`, `/guidelines`, middleware gate, 9 new unit tests. Unit suite now 105 tests, 104 pass (same single `discovery.test.ts` sandbox failure). The migration and `supabase/tests/0031_legal_consent.sql` have NOT been executed (no local Postgres).
- Still not started: universal profiles (`/u/username`), admin portal/MFA, ZIP/PDF upload, support + Groq.
- Interface sound (see `docs/SOUND.md`): Aura audio enabled, quiet master volume, gesture-gated start, global on/off (header button + Settings). Browser-verified gating and switch; real-speaker loudness not verified. Signed-out visitors get a dismissible legal notice instead of a gate. Unit suite: 110 tests, 109 pass (same `discovery.test.ts` sandbox failure).
