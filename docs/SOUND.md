# Interface sound

Aura Clash ships a synthesised sound engine (oscillators and noise) and can optionally use WAV samples. M2M enables it with these rules:

- **Respects autoplay.** `loader.js` keeps the engine muted, so it never creates an `AudioContext`, until the first real user gesture (`pointerdown`, `keydown` or `touchend`). Nothing plays on page load. Browser-verified: 0 audio contexts before the first click, 1 running context after it.
- **Subtle.** Every context routes through a master gain of 0.28 and a compressor (the engine connects straight to `ctx.destination`, so the loader makes `destination` the master). The master level lives in `MASTER_VOLUME` in `public/aura-clash/loader.js`.
- **Global on/off.** `localStorage m2m-sound` (`"off"` disables; default on). Controls: a speaker button in the header and an "Interface sounds" toggle in Settings, kept in sync through the `m2m:sound` event (`src/lib/sound.ts`). Device-local, like the theme. When off, the engine is muted and the master gain is 0; a stored "off" stays silent even after clicks.
- **Reduced motion.** With reduced motion on, Aura controls are replaced by native ones, so there are no Aura sounds.
- **Sakuga untouched.** Sakuga has no audio, and the audio layer does not touch its code or effects.
- **Samples are optional.** The sample WAV files are not in the project. If you add them as `public/aura-clash/sounds/<name>.wav` (names are listed in `button.js`, e.g. `lv3-max-alt.wav`), the loader detects the pack with one HEAD request and uses it; otherwise the synthesised fallback plays and no failing sample requests are made. Check the pack's licence before shipping it.

Not verified: how the sounds actually sound on real speakers (no audio output here). Please listen on desktop and a phone and adjust `MASTER_VOLUME` if needed.
