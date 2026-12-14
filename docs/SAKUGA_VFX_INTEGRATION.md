# Sakuga VFX integration

M2M vendors the upstream Sakuga VFX custom elements under `public/sakuga-vfx/` and loads them from the root layout with Next.js `beforeInteractive` scripts before hydration. The component JavaScript is copied unmodified from https://github.com/finktheartist/sakuga-vfx. The upstream MIT license is included alongside the files.

The upstream README labels the collection “The twelve”, but its component table and repository contain eleven controls: button, toggle, slider, checkbox, radio, input, tabs, progress, rating, toast and tooltip.

## M2M wiring

- Button: authentication and series creation submits, likes, follows and upload retries.
- Toggle: right-to-left reader setting.
- Slider: page navigation in page-reading mode.
- Checkbox: reader image-spacing preference.
- Radio: reader background selection.
- Input: global series search.
- Tabs: vertical/page reader mode.
- Progress: reader position and per-image upload progress.
- Rating: series ratings.
- Toast: global success feedback for likes, follows and ratings.
- Tooltip: reader-mode help.

React wrappers in `src/components/SakugaControls.tsx` bridge custom-element events/properties to the existing React state and action handlers. The VFX layer is decorative: it does not replace Supabase/API actions or determine whether an operation succeeded. The success check is shown only when the action callback explicitly returns `true`.

The Sakuga palette is mapped to M2M's existing theme variables. Reduced-motion behavior remains provided by the upstream core.

## Shared control edge (design tokens)
`globals.css` defines `--edge-w` (2px) and `--edge` (text colour at 48%, about 3:1 against the background). Native `.btn` / `.neu-in`
use them directly; Sakuga picks them up through `--sk-bw`, `--sk-r`, `--sk-btn-line` and `--sk-alt-line`.
Sakuga's type and padding are hard-coded in its shadow CSS, so `public/sakuga-vfx/m2m-skin.js` adopts a small stylesheet into
each `sakuga-button` / `sakuga-input` shadow root (bundles stay unedited). Verified only in a static Chromium harness
(computed styles and screenshot), not inside the built app. Aura Clash controls keep their own expressive look by design.
