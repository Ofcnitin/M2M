"use client";
import { useEffect, useState } from "react";
import { readSoundPref, setSoundPref, type SoundPref } from "@/lib/sound";

/** Small header button for the global sound setting. Native on purpose: it must work with or without Aura. */
export function SoundToggle() {
  const [pref, setPref] = useState<SoundPref | null>(null);
  useEffect(() => {
    const sync = () => setPref(readSoundPref());
    sync();
    window.addEventListener("m2m:sound", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("m2m:sound", sync); window.removeEventListener("storage", sync); };
  }, []);
  if (!pref) return <span aria-hidden="true" style={{ width: 36, height: 36 }} />;
  const on = pref === "on";
  return (
    <button type="button" className="btn grid h-9 w-9 place-items-center !p-0" aria-pressed={on} aria-label={on ? "Interface sounds on. Turn off" : "Interface sounds off. Turn on"}
      title={on ? "Sounds on" : "Sounds off"} onClick={() => setSoundPref(on ? "off" : "on")}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5z" />
        {on ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></> : <><path d="m16 9 5 6" /><path d="m21 9-5 6" /></>}
      </svg>
    </button>
  );
}
