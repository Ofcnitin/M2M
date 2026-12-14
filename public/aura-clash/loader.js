/* Aura Clash UI loader. The component bundles share one guarded window.AuraClash runtime.
   M2M layout/text fixes are injected into every control's shadow root (see M2M_SHADOW_CSS)
   instead of editing the vendored bundles. */
(() => {
  const files = ["button.js", "hold.js", "dropzone.js", "meter.js", "copy.js", "toast.js",
    "input.js", "checkbox.js", "toggle.js", "radio.js", "tabs.js"];

  const M2M_SHADOW_CSS = `
/* ---- shared: a control is its visible shape, not the 245px gallery stage ---- */
.ac-body .stage { min-height: 0 !important; flex: 0 0 auto; }
.ac-body .cell { min-height: 0 !important; padding: 0 !important; }
:host { max-width: 100%; }

/* ---- aura-button (key: button) ---- */
.cell[data-k="button"] .stage { padding: 30px 14px 10px; }
.ac-body .unleash { white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: 17px; padding: 12px 34px 12px 30px; }
.ac-body .unleash:disabled { cursor: not-allowed; filter: grayscale(.85) brightness(.8); opacity: .65; }

/* ---- aura-hold (key: seal): fixed 230px pill clipped long labels ---- */
.cell[data-k="seal"] .stage { padding: 8px 0; }
.ac-body .seal-wrap { width: auto; max-width: 100%; }
.ac-body .seal { height: auto; width: auto; padding: 10px 0; }
.ac-body .seal-btn { width: auto; min-width: 200px; max-width: 100%; padding: 0 30px; }
.ac-body .seal-btn .en { font-size: 14px; letter-spacing: .06em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* ---- aura-dropzone ---- */
.cell[data-k="dropzone"] .stage { padding: 0; }
.ac-body .drop-wrap { width: min(420px, 100%); padding: 14px 14px 10px; }
.ac-body .drop-stage { width: 100%; height: 156px; }
.ac-body .drop-zone { width: 100%; max-width: 420px; height: 148px; padding: 0 22px; text-align: center; }
.ac-body .drop-zone .dz-lbl { display: block; text-align: center; max-width: 100%; line-height: 1.35; }
.ac-body .drop-file { display: none !important; }

/* ---- aura-meter (key: meter): gallery LV / 1-2-3 chrome is meaningless for uploads ---- */
.cell[data-k="meter"] .stage { padding: 14px 0 6px; }
.ac-body .meter-wrap { width: min(440px, 100%); }
.ac-body .meter { height: 46px; }
.ac-body .meter .pill { top: 4px; }
.ac-body .meter .lv, .ac-body .meter .num, .ac-body .meter .seg { display: none !important; }

/* ---- aura-copy ---- */
.cell[data-k="copy"] .stage { padding: 0; }
.ac-body .copy-wrap { width: min(420px, 100%); padding: 14px 0 8px; }
.ac-body .copy-stage { width: 100%; }
.ac-body .copy-code { min-width: 0; }

/* ---- aura-toast (key: nm): idle state was a visible grey 268px rounded square ---- */
.cell[data-k="nm"] .stage { padding: 0; }
.ac-body .nm-outer { width: min(420px, calc(100vw - 32px)); }
.ac-body .nm { background: transparent !important; border-color: transparent !important; box-shadow: none !important; pointer-events: none; }
.ac-body .nm .dim { display: none !important; }
.ac-body .nm .toast.up { pointer-events: auto; }

/* ---- aura-checkbox (key: guard): single-row mode ---- */
.cell[data-k="guard"] .stage { padding: 0; }
.ac-body .parry-wrap { width: auto; padding: 4px 6px; }
.ac-body .all-clear-pill, .ac-body .parry-chips, .ac-body .parry-tag { display: none !important; }
.ac-body .parry-row:nth-child(n+2) { display: none !important; }
.ac-body .parry-list { width: auto; }
:host([bare]) .ac-body .parry-row .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
:host([bare]) .ac-body .parry-row { padding: 6px; gap: 0; }

/* ---- aura-toggle (key: tp) ---- */
.cell[data-k="tp"] .stage { padding: 0; }
.ac-body .tp-wrap { width: auto; padding: 4px 8px; }
.ac-body .tp-row { padding: 14px 30px; }
.ac-body .tp-chips { display: none !important; }
:host([bare]) .ac-body .tp-cap { display: none; }

/* ---- aura-radio (key: radio) ---- */
.cell[data-k="radio"] .stage { padding: 0; }
.ac-body .radio-wrap { width: auto; padding: 6px 8px 6px 40px; }
.ac-body .radio label[hidden] { display: none !important; }

/* ---- aura-tabs (key: tabs) ---- */
.cell[data-k="tabs"] .stage { padding: 0; }
.ac-body .tabs-wrap { padding: 26px 10px 6px; }
.ac-body .tabpanel { display: none !important; }
.ac-body .tabs button[hidden] { display: none !important; }

/* ---- aura-input (key: ki) ---- */
.cell[data-k="ki"] .stage { padding: 0; }
.ac-body .ki { width: 100%; padding: 28px 4px 12px; }
.ac-body .ki input { width: 100%; min-width: 0; }

/* ---- M2M skin: aura-button / aura-hold read as M2M controls, not as a game UI ----
   The vendored look (skewed 17px italic caps, cyan neon) clashed with the native
   .btn / .btn-primary. Colours, edge and radius come from the page tokens, which inherit into this shadow root:
   --m2m-ink, --m2m-bg, --m2m-lo, --m2m-hi (Aura defines its own --ink/--bg, so these are namespaced), --edge, --edge-w, --accent-ink. The resting flame and the click / hold burst canvases are kept. */
.cell[data-k="button"] .stage { padding: 0 !important; }
.ac-body .unleash, .ac-body .seal-btn {
  transform: none !important; font: 600 14px/1.25 Sora, system-ui, sans-serif !important; font-style: normal !important;
  text-transform: none !important; letter-spacing: 0 !important; text-shadow: none !important; backdrop-filter: none !important;
  border: var(--edge-w, 2px) solid var(--edge, rgba(0, 0, 0, .48)) !important; border-radius: 1rem !important; padding: 8px 16px !important;
}
.ac-body .unleash::before, .ac-body .unleash::after { display: none !important; }
/* primary action = native .btn-primary */
.ac-body .unleash { background: var(--m2m-ink, #000) !important; color: var(--m2m-bg, #fff) !important; box-shadow: none !important; }
.ac-body .unleash:active { transform: scale(.98) !important; }
/* hold-to-confirm (destructive) = native .btn with a progress wash */
.ac-body .seal { padding: 0 !important; }
.ac-body .seal-btn { background: var(--m2m-bg, #fff) !important; color: var(--m2m-ink, #000) !important; width: auto !important; height: auto !important; min-width: 0 !important;
  box-shadow: 4px 4px 9px var(--m2m-lo, #c3cfde), -4px -4px 9px var(--m2m-hi, #fff) !important; }
.ac-body .seal-fill { background: color-mix(in srgb, var(--m2m-ink, #000) 22%, transparent) !important; }
.ac-body .seal-btn .en { text-shadow: none !important; -webkit-text-stroke: 0 !important; font: inherit !important; letter-spacing: 0 !important; text-transform: none !important; }
.ac-body .unleash:focus-visible, .ac-body .seal-btn:focus-visible { outline: 2px solid var(--accent-ink, #1f5f9e) !important; outline-offset: 2px; }
`;


  /* ---------------------------------------------------------------------------------------------
     Audio. Aura's engine synthesises its sounds and creates its AudioContext lazily.
     1. Quiet: every context gets a master gain + compressor (the engine connects straight to
        ctx.destination, so we make `destination` the master). Volume is deliberately low.
     2. Autoplay: the engine stays muted (so it never even creates a context) until the first real
        user gesture, then follows the user's preference. Nothing ever plays on page load.
     3. Global switch: localStorage "m2m-sound" = "off" (set by lib/sound.ts), live via m2m:sound.
     Sakuga has no audio; its visual effects are not touched.
  --------------------------------------------------------------------------------------------- */
  const SOUND_KEY = "m2m-sound";
  const MASTER_VOLUME = 0.28;
  const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } };
  let armed = !!navigator.userActivation?.hasBeenActive;
  const masters = (window.__m2mMasters = window.__m2mMasters || new Set());

  const NativeAC = window.AudioContext;
  if (NativeAC && !NativeAC.__m2m) {
    const Quiet = class extends NativeAC {
      constructor(...args) {
        super(...args);
        const real = this.destination;
        const master = this.createGain();
        master.gain.value = soundOn() ? MASTER_VOLUME : 0;
        const comp = this.createDynamicsCompressor(); // tames the loudest synthesised peaks
        comp.threshold.value = -26; comp.knee.value = 24; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
        master.connect(comp); comp.connect(real);
        Object.defineProperty(this, "destination", { get: () => master });
        masters.add(master);
      }
    };
    Quiet.__m2m = true;
    window.AudioContext = Quiet;
  }

  const applySound = () => {
    const on = soundOn();
    masters.forEach((m) => { try { m.gain.value = on ? MASTER_VOLUME : 0; } catch { /* closed context */ } });
    if (window.AuraClash) window.AuraClash.muted = !(on && armed);
  };
  const arm = () => {
    if (armed) return;
    armed = true;
    applySound();
  };
  if (!armed) {
    ["pointerdown", "keydown", "touchend"].forEach((type) => window.addEventListener(type, arm, { capture: true, once: true, passive: true }));
  }
  window.addEventListener("m2m:sound", applySound);
  window.addEventListener("storage", (e) => { if (e.key === SOUND_KEY) applySound(); });

  // Optional sample pack: if /aura-clash/sounds/*.wav is present the engine uses it, otherwise its synthesised
  // fallback plays. Probe once so a missing pack does not fire ~30 failing requests.
  const SAMPLE_PROBE = "/aura-clash/sounds/lv3-max-alt.wav";
  const probeSamples = () => fetch(SAMPLE_PROBE, { method: "HEAD" }).then((r) => {
    if (r.ok) { window.AuraClash?.sounds("/aura-clash/sounds/"); return; }
    throw new Error("no samples");
  }).catch(() => {
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input?.url ?? String(input);
      return /\/sounds\/[a-z0-9-]+\.wav(\?|$)/i.test(url) ? Promise.resolve(new Response(null, { status: 404 })) : realFetch(input, init);
    };
  });

  const load = (file) => new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-aura-src="${file}"]`)) return resolve();
    const script = document.createElement("script");
    script.src = `/aura-clash/${file}`;
    script.type = "module";
    script.async = false;
    script.dataset.auraSrc = file;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load Aura Clash component: ${file}`));
    document.head.appendChild(script);
  });

  let extraSheet = null;
  const patchAdopt = (aura) => {
    if (aura.__m2mAdoptPatched) return;
    aura.__m2mAdoptPatched = true;
    const original = aura.adopt;
    const canConstruct = typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype;
    const addExtra = (root) => {
      if (root.__m2mExtra) return;
      root.__m2mExtra = true;
      if (root.adoptedStyleSheets !== undefined && canConstruct) {
        if (!extraSheet) { extraSheet = new CSSStyleSheet(); extraSheet.replaceSync(M2M_SHADOW_CSS); }
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, extraSheet];
      } else {
        const style = document.createElement("style");
        style.textContent = M2M_SHADOW_CSS;
        root.append(style);
      }
    };
    aura.adopt = (root) => { original(root); addExtra(root); };
    // Controls that connected before this patch landed get the fixes too.
    aura.__m2mRetrofit = () => aura.instances?.forEach((el) => el.shadowRoot && addExtra(el.shadowRoot));
  };

  const osDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : osDark(); };
  const configure = () => {
    const aura = window.AuraClash;
    if (!aura) return;
    patchAdopt(aura);
    aura.muted = true; // applySound() unmutes after the first user gesture, if sound is on
    aura.field(false);
    aura.setElement("thunder");
    aura.setTheme(isDark() ? "dark" : "paper");
    aura.setMotion(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "twos" : "smooth");
  };

  files.reduce((chain, file) => chain.then(() => load(file)).then(() => { if (window.AuraClash) patchAdopt(window.AuraClash); }), Promise.resolve())
    .then(() => {
      configure();
      window.AuraClash?.__m2mRetrofit?.();
      applySound();
      probeSamples();
      window.__m2mAuraReady = true;
      window.dispatchEvent(new CustomEvent("m2m:aura-ready"));
      window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => window.AuraClash?.setTheme(isDark() ? "dark" : "paper"));
      window.addEventListener("m2m:theme", () => window.AuraClash?.setTheme(isDark() ? "dark" : "paper"));
      window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", (event) => window.AuraClash?.setMotion(event.matches ? "twos" : "smooth"));
    })
    .catch((error) => console.error("Aura Clash failed to initialise", error));
})();
