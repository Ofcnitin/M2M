# Header, navigation and the floating dock

A rearrangement of existing controls; routes, handlers and permissions are unchanged.

**Header (one row).** `M2M` logo on the left; on the right, in this order: notifications bell (with its unread badge), sign-out icon, dark-mode toggle. Guests see "Sign in" in place of the bell and sign-out icon. Components: `AuthNav` (bell + sign-out), `NotificationBell`, `ThemeToggle`; layout in `src/app/layout.tsx`, styles `.m2m-header-*` in `globals.css`.

**Primary navigation.** `PrimaryNav`: Home and Discover only, a two-column grid so the buttons are equal in width and height; `aria-current` marks the current page.

**Search.** `SearchControl`: one full-width field with the magnifier inside, placeholder "Search...", no button. The field is a web component (`sakuga-input`), so Enter is handled explicitly on the form; submitting goes to `/discover?q=...` as before.

**Floating dock.** `LiquidGlassDock`: Library, Studio, Settings, an icon above each label. `position: fixed`, centred, 1rem side margins (plus safe-area insets), `z-index: 30`, floating over the content: it takes no space in the document flow. The footer gets bottom padding (`--dock-clear`) so the last links can scroll above it, and the two other floating elements that used to sit in that corner (support bubble, legal notice) are lifted by the same variable. Guests who tap Library, Studio or Settings are sent to sign in, as before.

**Liquid Glass (dock only).** `src/lib/liquid-glass.ts` (WebGL2) refracts a snapshot of the page behind the dock, `src/lib/glass-backdrop.ts`:
- A browser cannot give WebGL the live pixels of a page, so the snapshot is a simplified repaint of the region behind the dock: page colour, element backgrounds and borders, images and the real text characters. Not painted: gradients, shadows, SVG, canvas, video, iframes, and cross-origin images that would taint the canvas (those appear as neutral grey). It refreshes on scroll, resize, theme/accent change, image load and content change; nothing runs while the page is still.
- Optics: rounded-rectangle distance field with a convex squircle bezel (15px), Snell's law (index 1.5) on the bezel normal, 1.08x magnification of the flat middle.
- Colour: none is added. The backdrop is mixed toward neutral smoke and capped to a smoky luminance so white labels keep >= 4.5:1; reflections are white/silver (R = G = B) from two edge lights plus a Fresnel rim. No dispersion, so no purple, blue, pink or rainbow.
- Fallbacks: no WebGL2, a lost context, or `prefers-reduced-transparency` -> the same dock with a plain smoky CSS background (`data-glass="css"`).

**Not in the header any more.** The Settings link (now in the dock), the Search button, and the speaker (interface sound) button. Sound is still a setting: Settings -> Appearance. `SoundToggle` is kept in `src/components` if you want it back in the header.

**Tests.** `e2e/navigation.spec.ts` (layout, order, sizes, scrolling, navigation, signed-in header with mocked Supabase, search, hydration) and `e2e/liquid-glass.spec.ts` (measures the rendered pixels: colourless, transparent corners, smoky contrast, magnification, rim bending, lit rim, redraw cost). The glass spec starts Chromium with software GL flags so it also runs without a GPU.
