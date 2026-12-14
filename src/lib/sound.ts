/** Global interface-sound preference (device-local). Default is ON; Aura only starts audio after a user gesture. */
export const SOUND_KEY = "m2m-sound";
export type SoundPref = "on" | "off";

export const parseSoundPref = (v: unknown): SoundPref => (v === "off" ? "off" : "on");

export function readSoundPref(): SoundPref {
  try { return parseSoundPref(localStorage.getItem(SOUND_KEY)); } catch { return "on"; }
}

/** Persist and notify (public/aura-clash/loader.js listens for m2m:sound and mutes/unmutes the Aura engine). */
export function setSoundPref(pref: SoundPref): void {
  try { if (pref === "off") localStorage.setItem(SOUND_KEY, "off"); else localStorage.removeItem(SOUND_KEY); } catch { /* storage blocked: applies for this visit */ }
  window.dispatchEvent(new CustomEvent("m2m:sound", { detail: pref }));
}
