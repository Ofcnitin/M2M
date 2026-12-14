import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOUND_KEY, parseSoundPref } from "../src/lib/sound";

const loader = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../public/aura-clash/loader.js"), "utf8");

test("sound preference defaults to on; only an explicit 'off' disables it", () => {
  assert.equal(parseSoundPref("off"), "off");
  for (const v of [null, undefined, "", "on", "mute", 0, false]) assert.equal(parseSoundPref(v), "on");
});

test("the loader reads the same storage key as lib/sound.ts and listens for m2m:sound", () => {
  assert.match(loader, new RegExp(`SOUND_KEY = "${SOUND_KEY}"`));
  assert.match(loader, /addEventListener\("m2m:sound"/);
});

test("autoplay: the engine starts muted and is only unmuted after a real user gesture", () => {
  assert.match(loader, /aura\.muted = true/);
  for (const type of ["pointerdown", "keydown", "touchend"]) assert.match(loader, new RegExp(`"${type}"`));
  assert.match(loader, /muted = !\(on && armed\)/);
});

test("audio is kept quiet: master gain below 0.5 plus a compressor on every context", () => {
  const vol = Number(/MASTER_VOLUME = ([0-9.]+)/.exec(loader)?.[1]);
  assert.ok(vol > 0 && vol <= 0.4, `master volume ${vol}`);
  assert.match(loader, /createDynamicsCompressor/);
});

test("Sakuga's visual effects are untouched by the audio layer", () => {
  const code = loader.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(code, /sakuga/i);
});
