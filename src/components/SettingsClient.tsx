"use client";
import { useEffect, useRef, useState } from "react";
import { AuraRadioGroup, AuraTabs, AuraToggleField } from "@/components/AuraControls";
import { loadReaderSettings, saveReaderSettings, type ReaderSettings } from "@/lib/reader-settings";
import { readSoundPref, setSoundPref, type SoundPref } from "@/lib/sound";
import { AccentPicker, BrandStylePicker } from "@/components/AccentAndBrand";
import {
  readContrastPref, readMotionPref, readThemePref, setContrastPref, setMotionPref, setThemePref,
  type ThemePref,
} from "@/lib/theme";

/** Device-local controls. They are read after mount so server and client markup match, then rendered. */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
const Placeholder = () => <div className="neu-in h-16 animate-pulse rounded-2xl" aria-hidden="true" />;

export function AppearanceSettings() {
  const mounted = useMounted();
  const [pref, setPref] = useState<ThemePref>("system");
  const [sound, setSound] = useState<SoundPref>("on");
  const own = useRef<ThemePref | null>(null); // a change made by this control must not remount it mid-animation
  useEffect(() => {
    setPref(readThemePref());
    setSound(readSoundPref());
    const syncSound = () => setSound(readSoundPref());
    window.addEventListener("m2m:sound", syncSound);
    const sync = () => { const next = readThemePref(); if (own.current === next) { own.current = null; return; } setPref(next); };
    window.addEventListener("m2m:theme", sync);
    return () => { window.removeEventListener("m2m:theme", sync); window.removeEventListener("m2m:sound", syncSound); };
  }, []);
  if (!mounted) return <Placeholder />;
  return (
    <div className="grid gap-2">
      {/* key: the header toggle can change the theme too, so remount to show the true selection */}
      <AuraRadioGroup key={pref} label="Theme" defaultValue={pref} onChange={(v) => { own.current = v as ThemePref; setThemePref(v as ThemePref); }} fallbackClassName="btn bg-transparent"
        options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
      <p className="text-xs text-mute">System follows your device and updates when it changes. When you are signed in, your theme follows you to your other devices.</p>
      <div className="mt-3"><AccentPicker /></div>
      <div className="mt-3"><BrandStylePicker /></div>
      {/* key: the header button can change this too */}
      <AuraToggleField key={sound} label="Interface sounds" defaultChecked={sound === "on"} onChange={(on) => { if ((on ? "on" : "off") !== sound) setSoundPref(on ? "on" : "off"); }}>Interface sounds (quiet effects on buttons and toggles; start after your first tap or click)</AuraToggleField>
    </div>
  );
}

export function ReadingSettings() {
  const mounted = useMounted();
  const [cfg, setCfg] = useState<ReaderSettings | null>(null);
  useEffect(() => setCfg(loadReaderSettings()), []);
  if (!mounted || !cfg) return <Placeholder />;
  const update = (patch: Partial<ReaderSettings>) => setCfg((c) => { const n = { ...(c as ReaderSettings), ...patch }; saveReaderSettings(n); return n; });
  return (
    <div className="grid gap-4">
      <div><p className="mb-1 text-mute">Reader width</p>
        <AuraRadioGroup label="Reader width" defaultValue={cfg.width} onChange={(v) => update({ width: v as ReaderSettings["width"] })} fallbackClassName="btn bg-transparent"
          options={[{ value: "narrow", label: "Narrow" }, { value: "medium", label: "Medium" }, { value: "wide", label: "Wide" }]} /></div>
      <div><p className="mb-1 text-mute">Image fitting (page mode)</p>
        <AuraTabs label="Image fitting" options={["Fit width", "Fit screen"]} selected={cfg.fit === "screen" ? 1 : 0} onChange={(i) => update({ fit: i === 1 ? "screen" : "width" })} /></div>
      <div><label className="mb-1 block text-mute" htmlFor="reader-bg">Reader background</label>
        <select id="reader-bg" className="btn bg-transparent" value={cfg.bg} onChange={(e) => update({ bg: e.target.value as ReaderSettings["bg"] })}>
          {([["theme", "Follow theme"], ["dark", "Dark"], ["black", "Black"], ["white", "White"]] as const).map(([v, l]) => <option key={v} value={v} className="text-black">{l}</option>)}
        </select></div>
      <AuraToggleField label="Small gap between pages" defaultChecked={cfg.gap} onChange={(gap) => update({ gap })}>Small gap between pages</AuraToggleField>
      <p className="text-xs text-mute">When you are signed in, these follow you to your other devices (the newest change wins). The reader&apos;s own panel uses the same values.</p>
    </div>
  );
}

export function AccessibilitySettings() {
  const mounted = useMounted();
  if (!mounted) return <Placeholder />;
  return (
    <div className="grid gap-3">
      <AuraToggleField label="Always reduce motion" defaultChecked={readMotionPref() === "reduce"} onChange={(on) => setMotionPref(on ? "reduce" : "system")}>Always reduce motion (turns off Aura and Sakuga effects)</AuraToggleField>
      <AuraToggleField label="High contrast text" defaultChecked={readContrastPref() === "high"} onChange={(on) => setContrastPref(on ? "high" : "normal")}>High contrast text</AuraToggleField>
      <p className="text-xs text-mute">These two follow you across devices when you are signed in. If your device already asks for reduced motion, M2M follows it whatever this is set to. All controls work with the keyboard (Tab, Space, Enter, arrow keys) and keep a plain native fallback for screen readers.</p>
    </div>
  );
}
