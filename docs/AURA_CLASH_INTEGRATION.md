# Aura Clash UI integration

## Scope

All eleven supplied Aura Clash controls are vendored under `public/aura-clash/` and loaded by `loader.js`. They are used alongside (not in place of) the Sakuga VFX layer; the reader's own settings panel (tabs, radio, toggle, checkbox, slider) stays on Sakuga so reader navigation gets no Aura effects.

| Aura component | M2M use | Existing behaviour retained |
| --- | --- | --- |
| `aura-button` | Chapter publish / schedule | `publish_chapter` RPC; label and disabled state now follow React state |
| `aura-hold` | Delete chapter / series, remove image | Delete runs only after `aura-confirm`; label follows React state ("Working…") |
| `aura-dropzone` | Chapter image selection | Type/size validation, signed R2 PUTs, worker |
| `aura-meter` | Per-image upload progress | Real `XMLHttpRequest.upload.onprogress` values |
| `aura-copy` | Copy series / chapter / creator link | Shows the path; the full URL is what is copied |
| `aura-toast` | `m2m:toast` success messages | Click-through overlay, invisible when idle |
| `aura-input` | Discover search, onboarding fields, series title | Hidden native mirror input keeps `name`, `required`, FormData and Enter-to-submit |
| `aura-checkbox` | Policy / terms / age / copyright confirmations | Mirror checkbox keeps `required` and FormData (`on` / `yes`) |
| `aura-toggle` | Notification and content preferences (now on `/settings`), reading and accessibility toggles | Mirror checkbox: unchecked submits nothing, as before |
| `aura-radio` | Content rating, chapter reading format, theme and reader width on `/settings` | Hidden input carries the value; 2 to 3 options only |
| `aura-tabs` | Comment sort (Oldest / Newest) | State stays in React; 2 to 3 tabs only |

| `aura-toggle` (header) | Dark / light theme switch (`ThemeToggle`) | Overrides the OS preference via `data-theme`, remembered in `localStorage`, applied before first paint; Aura palette follows it |

Left native on purpose: sign-in / sign-up fields (password managers), textareas, multi-select checkbox groups (genres, content warnings), `<select>` lists with more than three options, and the five-way library status tabs (the Aura tabs control holds three).

## Fixes in this revision

- **Transparent square.** Every control's shadow stylesheet kept a 245px `min-height` gallery stage, and the toast kept a visible 268px grey panel that also blocked clicks. `loader.js` now injects an M2M stylesheet into each shadow root (`M2M_SHADOW_CSS`): stages collapse to the control, the toast panel is transparent and `pointer-events:none` except the live toast.
- **Text.** The hold pill clipped long labels ("OLD TO DELETE CHAPTE"); it now grows and ellipsises. Dropzone label is centred. Gallery-only meter text (LV / 1-2-3) is hidden. Copy shows a path instead of a truncated absolute URL.
- **Stale label/disabled.** The vendored button and hold read `label` / `disabled` once at connect; wrappers now push changes (publish button was never re-enabled when assets finished uploading).
- **React 19 crash.** React 19 assigns `value` as a property before a custom element connects, which threw `this.set is not a function` for `aura-meter` (and would for `aura-input`). Values are now applied after mount.
- **Copy text.** For the same reason the copy element could fall back to its demo string; the wrapper now sets `text` after mount.
- Wrappers only mount once `loader.js` has finished and installed the fixes (`window.__m2mAuraReady`), with native fallbacks before that and under reduced motion.

## Runtime configuration

`loader.js` loads the eleven ESM bundles sequentially. They share a guarded `window.AuraClash` runtime. Audio is muted, the global WebGL field is off, the palette is the Thunder preset with reduced saturation, and theme/motion follow the OS.

## Third-party licence

Aura Clash UI source bundles are attributed in their headers to finktheartist and distributed under the MIT License. The notice is included at `public/aura-clash/LICENSE`. Source project: https://github.com/finktheartist/aura-clash-ui.

## Verification status

- Headless Chromium (software WebGL) ran a React 19 harness against the real wrappers and bundles: label/disabled sync, hold label, copy text, required-field blocking, typing mirrored into FormData, Enter-to-submit, checkbox / toggle / radio / tabs state, and that the idle toast host does not intercept clicks all passed.
- All eleven bundles pass Node ES-module syntax validation; changed TSX files pass esbuild parsing and a strict `tsc` pass on `AuraControls.tsx` (against stubbed React types).
- Not run here: the full `tsc`, the Vitest suite and the Playwright suite (no `node_modules`, no network). Run them before deploying.

## Button skin (aura-button, aura-hold)
`public/aura-clash/loader.js` (`M2M_SHADOW_CSS`) restyles the two buttons to match native controls: `aura-button` = `.btn-primary`
(ink fill, 2px `--edge` border, 1rem radius, 14px Sora, no skew/neon; the resting flame is kept), `aura-hold` = `.btn` (neumorphic surface, progress wash).
Aura defines its own `--ink`/`--bg` inside its shadow root, so the skin reads namespaced tokens `--m2m-ink/-bg/-lo/-hi` (defined on `:root` in
`globals.css`). The resting flame, click burst and hold vortex canvases are kept. Checked in a static Chromium harness
(computed styles, light/dark screenshots, click event fires, hold wash renders). The `aura-confirm` event did not fire in headless
automation with either the original or the skinned loader, so hold-to-confirm completion is unverified and must be tried by hand.
