"use client";
import { useEffect, useState } from "react";
import {
  ACCENT_PRESETS, BRAND_FONTS, DEFAULT_ACCENT, normalizeHex, readAccentPref, readBrandFontPref, setAccentPref, setBrandFontPref,
} from "@/lib/appearance";

/** Re-reads a stored preference whenever Settings, the sync layer or another tab changes it. */
function useStored<T>(read: () => T, event: string, initial: T): T {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    const sync = () => setV(read());
    sync();
    window.addEventListener(event, sync); window.addEventListener("storage", sync);
    return () => { window.removeEventListener(event, sync); window.removeEventListener("storage", sync); };
  }, [read, event]);
  return v;
}

const RING = "peer-checked:outline peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent";

/** Accent colour: 8 presets, a colour picker, and a hex-code box. The default light blue clears the override. */
export function AccentPicker() {
  const accent = useStored(readAccentPref, "m2m:accent", null as string | null);
  const [draft, setDraft] = useState(""); const [error, setError] = useState(false);
  useEffect(() => { setDraft(accent ?? ""); setError(false); }, [accent]);
  const current = accent ?? DEFAULT_ACCENT;
  const isPreset = ACCENT_PRESETS.some((p) => p.hex === current);
  const choose = (hex: string) => setAccentPref(hex === DEFAULT_ACCENT ? null : hex);
  const applyDraft = () => { const hex = normalizeHex(draft); if (!hex) { setError(true); return; } setError(false); choose(hex); };
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-mute">Accent colour</legend>
      <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Accent colour presets">
        {ACCENT_PRESETS.map((p) => (
          <label key={p.id} className="relative cursor-pointer" title={p.label}>
            <input type="radio" name="accent" className="peer sr-only" checked={p.hex === current} onChange={() => choose(p.hex)} aria-label={p.label} />
            <span className={`neu-sm flex h-10 w-10 items-center justify-center rounded-full ${RING}`} style={{ background: p.hex }}>
              {p.hex === current && <span aria-hidden="true" className="text-sm font-bold text-black">✓</span>}
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="accent-hex" className="mb-1 block text-xs text-mute">Your own colour code (hex)</label>
          <div className="flex items-center gap-2">
            <input id="accent-hex" className="neu-in w-32 px-3 py-2 text-sm" value={draft} placeholder="#7fb6f0" maxLength={7} spellCheck={false} autoComplete="off" inputMode="text"
              aria-invalid={error || undefined} aria-describedby="accent-hex-help"
              onChange={(e) => { setDraft(e.target.value); setError(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyDraft(); } }} />
            <button type="button" className="btn" onClick={applyDraft}>Apply</button>
            <input type="color" aria-label="Pick a colour" className="h-9 w-12 cursor-pointer rounded-xl border-0 bg-transparent p-0" value={current} onChange={(e) => choose(e.target.value.toLowerCase())} />
          </div>
        </div>
        {accent && <button type="button" className="btn" onClick={() => setAccentPref(null)}>Reset to light blue</button>}
      </div>
      <p id="accent-hex-help" className={`text-xs ${error ? "text-red-600" : "text-mute"}`} role={error ? "alert" : undefined}>
        {error ? "That is not a colour code. Use 3 or 6 hex digits, like #7fb6f0 or f80." : isPreset ? "Pick a preset, or type a code like #7fb6f0 for any other colour." : "Custom colour in use. The app adjusts its shade so text stays readable in light and dark."}
      </p>
    </fieldset>
  );
}

/** App-name style: plain text by default; Style 1-6 change how "M2M" looks in the header only. */
export function BrandStylePicker() {
  const style = useStored(readBrandFontPref, "m2m:brandfont", null as string | null);
  const sample = "text-2xl leading-none";
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-mute">App name style</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="App name style">
        <label className="relative cursor-pointer">
          <input type="radio" name="brand-style" className="peer sr-only" checked={style === null} onChange={() => setBrandFontPref(null)} />
          <span className={`neu-in flex h-20 flex-col items-center justify-center gap-1 rounded-2xl ${RING}`}>
            <span className={`${sample} font-bold tracking-tight`}>M<span className="text-accent">2</span>M</span>
            <span className="text-xs text-mute">Plain text (default)</span>
          </span>
        </label>
        {BRAND_FONTS.map((f) => (
          <label key={f.id} className="relative cursor-pointer">
            <input type="radio" name="brand-style" className="peer sr-only" checked={style === f.id} onChange={() => setBrandFontPref(f.id)} />
            <span className={`neu-in flex h-20 flex-col items-center justify-center gap-1 rounded-2xl ${RING}`}>
              <span className={`${sample} brand-sample`} style={{ fontFamily: f.family }}>M<span className="text-accent">2</span>M</span>
              <span className="text-xs text-mute">{f.label}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-mute">Changes how the M2M name looks in the header. Everything else keeps the normal font. Your choice follows you to your other devices when you are signed in.</p>
    </fieldset>
  );
}
