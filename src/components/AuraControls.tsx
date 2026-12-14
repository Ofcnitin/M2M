"use client";

import { createElement, useEffect, useRef, useState } from "react";

type Action = () => boolean | void | Promise<boolean | void>;


/** True only after loader.js has loaded every bundle AND installed the M2M shadow-root fixes. */
function useAuraReady(tag = "aura-button") {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const update = () => setReady(!!(window as any).__m2mAuraReady && !!window.customElements?.get(tag) && !!(window as any).AuraClash);
    update();
    window.addEventListener("m2m:aura-ready", update);
    return () => window.removeEventListener("m2m:aura-ready", update);
  }, [tag]);
  return ready;
}

/** Runs an action at most once at a time. The ref blocks a second event in the same tick, before React re-renders. */
function useSingleFlight(action: Action) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const run = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try { await action(); }
    catch (error) {
      console.error("Action failed", error);
      window.dispatchEvent(new CustomEvent("m2m:toast", { detail: { message: "Something went wrong. Please try again." } }));
    } finally { inFlight.current = false; setPending(false); }
  };
  const latest = useRef(run);
  latest.current = run;
  return { pending, run: () => latest.current() };
}

function useReducedMotion() {
  // Render the safe native fallback until the browser preference is known.
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches || document.documentElement.dataset.motion === "reduce");
    update();
    query.addEventListener?.("change", update);
    window.addEventListener("m2m:motion", update);
    return () => { query.removeEventListener?.("change", update); window.removeEventListener("m2m:motion", update); };
  }, []);
  return reduced;
}

export function AuraButton({ children, onClick, disabled = false, className = "", label }: {
  children: React.ReactNode; onClick: Action; disabled?: boolean; className?: string; label?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-button");
  const { pending, run } = useSingleFlight(onClick);
  const blocked = disabled || pending;
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !ready) return;
    const handler = () => { if (!blocked) void run(); };
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [blocked, reduced, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = label ?? String(children);
  useEffect(() => {
    const el = ref.current as any;
    if (!el || reduced || !ready) return;
    // The custom element reads label/disabled only once at connect time; keep them in sync with React.
    el.disabled = blocked;
    if (el._btn && el._btn.textContent !== text) el._btn.textContent = text;
  }, [text, blocked, reduced, ready]);
  if (reduced || !ready) return <button type="button" disabled={blocked} aria-busy={pending || undefined} onClick={() => { void run(); }} className={`btn-primary ${className}`}>{children}</button>;
  return createElement("aura-button" as any, {
    ref, label: text, disabled: blocked || undefined, "aria-busy": pending || undefined,
    className: `m2m-aura-button ${className}`, "aria-label": text,
  });
}

export function AuraHoldConfirm({ label, onConfirm, className = "" }: { label: string; onConfirm: Action; className?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-hold");
  const { pending: busy, run } = useSingleFlight(onConfirm);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !ready) return;
    const confirm = () => { void run(); };
    el.addEventListener("aura-confirm", confirm);
    return () => el.removeEventListener("aura-confirm", confirm);
  }, [reduced, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = busy ? "Working…" : `Hold to ${label.toLowerCase()}`;
  useEffect(() => {
    const root = (ref.current as any)?.shadowRoot as ShadowRoot | undefined;
    if (!root || reduced || !ready) return;
    const en = root.querySelector(".seal-btn .en");
    if (en && en.textContent !== text) en.textContent = text;
    root.querySelector(".seal-btn")?.setAttribute("aria-label", text);
  }, [text, reduced, ready]);
  if (reduced || !ready) return <button type="button" className={`btn ${className}`} disabled={busy} aria-busy={busy || undefined} onClick={() => { if (!busy && window.confirm(`${label}? This action cannot be undone.`)) void run(); }}>{busy ? "Working…" : label}</button>;
  return createElement("aura-hold" as any, {
    ref, label: text,
    className: `m2m-aura-hold ${className}`, "aria-disabled": busy || undefined,
    style: busy ? { pointerEvents: "none", opacity: 0.55 } : undefined,
  });
}

export function AuraDropzone({ onFiles, disabled = false, label = "Drop chapter images here or tap to choose", accept = "image/jpeg,image/png,image/webp", multiple = true }: {
  onFiles: (files: FileList | File[]) => void; disabled?: boolean; label?: string; accept?: string; multiple?: boolean;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-dropzone");
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !ready) return;
    const handler = (event: Event) => {
      const files = (event as CustomEvent<FileList>).detail;
      if (files?.length) onFiles(files);
    };
    el.addEventListener("aura-files", handler);
    return () => el.removeEventListener("aura-files", handler);
  }, [onFiles, reduced, ready]);
  if (reduced || !ready) return <label className="neu-in block cursor-pointer p-6 text-center text-sm text-mute">{label}<input type="file" multiple={multiple} accept={accept} disabled={disabled} className="mt-3 block w-full text-sm" onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.currentTarget.value = ""; }} /></label>;
  return createElement("aura-dropzone" as any, {
    ref, label, accept, multiple: multiple || undefined, disabled: disabled || undefined,
    className: "m2m-aura-dropzone", style: disabled ? { pointerEvents: "none", opacity: 0.55 } : undefined,
  });
}

export function AuraMeter({ value, label }: { value: number; label: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-meter");
  const pct = Math.max(0, Math.min(1, value)) * 100;
  useEffect(() => {
    if (ref.current && !reduced && ready) (ref.current as any).value = pct;
  }, [pct, reduced, ready]);
  if (reduced || !ready) return <div className="mt-2" aria-label={`${label}: ${Math.round(pct)}%`}><div className="h-2 overflow-hidden rounded-full bg-slate-300/70"><div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} /></div><span className="sr-only">{Math.round(pct)}%</span></div>;
  return createElement("aura-meter" as any, { ref, label, className: "m2m-aura-meter" });
}

export function AuraCopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-copy");
  const [status, setStatus] = useState("");
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !ready) return;
    const success = () => { setStatus("Copied"); window.dispatchEvent(new CustomEvent("m2m:toast", { detail: { message: "Link copied" } })); };
    const failure = () => { setStatus("Copy unavailable"); window.dispatchEvent(new CustomEvent("m2m:toast", { detail: { message: "Couldn't copy automatically. Select the link and copy it manually." } })); };
    el.addEventListener("aura-copy-success", success);
    el.addEventListener("aura-copy-error", failure);
    return () => { el.removeEventListener("aura-copy-success", success); el.removeEventListener("aura-copy-error", failure); };
  }, [reduced, ready]);
  useEffect(() => {
    const el = ref.current as any;
    if (!el || reduced || !ready) return;
    el.text = text; // full value is what gets copied
    let shown = text;
    try { const u = new URL(text); shown = `${u.pathname}${u.search}` || text; } catch { /* not a URL: show as-is */ }
    const code = el.shadowRoot?.querySelector(".copy-code");
    if (code) { code.textContent = shown; code.setAttribute("title", text); }
    el.shadowRoot?.querySelector(".copy-btn")?.setAttribute("aria-label", `${label}: ${text}`);
  }, [text, label, reduced, ready]);
  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
      window.dispatchEvent(new CustomEvent("m2m:toast", { detail: { message: "Link copied" } }));
    } catch { setStatus("Copy unavailable"); window.dispatchEvent(new CustomEvent("m2m:toast", { detail: { message: "Couldn't copy automatically. Select the link and copy it manually." } })); }
  }
  if (reduced || !ready) return <button type="button" className="btn" onClick={copy}>{label}{status ? ` · ${status}` : ""}</button>;
  return createElement("aura-copy" as any, { ref, text, className: "m2m-aura-copy", "aria-label": label });
}

export function AuraCopyLink({ path, label }: { path: string; label: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => { setUrl(new URL(path, window.location.origin).toString()); }, [path]);
  return url ? <AuraCopyButton text={url} label={label} /> : null;
}

export function AuraToastHost() {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const ready = useAuraReady("aura-toast");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message ?? "Done";
      const api = (ref.current as any)?._ctx?.api?.nm;
      if (!reduced && ready && typeof api?.arrive === "function") {
        setFallback("");
        api.arrive(message);
      } else {
        setFallback(message);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => setFallback(""), 4000);
      }
    };
    window.addEventListener("m2m:toast", show);
    return () => { window.removeEventListener("m2m:toast", show); if (timer) clearTimeout(timer); };
  }, [reduced, ready]);
  return <>
    {!reduced && ready && createElement("aura-toast" as any, { ref, heading: "M2M", className: "m2m-aura-toast" })}
    <div className="m2m-aura-toast-fallback" role="status" aria-live="polite">{fallback}</div>
  </>;
}


/* ------------------------------------------------------------------------------------------
   Form-aware controls. The Aura elements live in a shadow root and are not form-associated, so
   each wrapper keeps a visually hidden native input as the source of truth for FormData,
   `required` validation and Enter-to-submit. Before Aura is ready (and in reduced-motion mode)
   the plain native control renders instead.
------------------------------------------------------------------------------------------- */

function useAuraActive(tag: string) {
  const reduced = useReducedMotion();
  const ready = useAuraReady(tag);
  return !reduced && ready;
}

export function AuraTextField({ name, type = "text", required, minLength, maxLength, pattern, defaultValue = "", placeholder, label, autoComplete, onChange, fallbackClassName = "", className = "" }: {
  name?: string; type?: string; required?: boolean; minLength?: number; maxLength?: number; pattern?: string;
  defaultValue?: string; placeholder?: string; label: string; autoComplete?: string;
  onChange?: (value: string) => void; fallbackClassName?: string; className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const mirror = useRef<HTMLInputElement | null>(null);
  const active = useAuraActive("aura-input");
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    const inner = (ref.current as any)?._input as HTMLInputElement | undefined;
    if (!inner || !active) return;
    inner.type = type;
    if (autoComplete) inner.autocomplete = autoComplete as any;
    if (maxLength) inner.maxLength = maxLength;
    const onInput = () => { setValue(inner.value); onChange?.(inner.value); };
    // A shadow-root input is not part of the surrounding form, so Enter has to submit it explicitly.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) mirror.current?.form?.requestSubmit(); };
    inner.addEventListener("input", onInput);
    inner.addEventListener("keydown", onKey);
    return () => { inner.removeEventListener("input", onInput); inner.removeEventListener("keydown", onKey); };
  }, [active, type, autoComplete, maxLength, onChange]);
  useEffect(() => {
    const inner = (ref.current as any)?._input as HTMLInputElement | undefined;
    if (inner && active && inner.value !== value) inner.value = value; // e.g. browser autofill landed on the mirror
  }, [value, active]);
  if (!active) {
    return <input name={name} type={type} required={required} minLength={minLength} maxLength={maxLength} pattern={pattern} autoComplete={autoComplete}
      value={value} placeholder={placeholder} aria-label={label} className={fallbackClassName}
      onChange={(e) => { setValue(e.target.value); onChange?.(e.target.value); }} />;
  }
  return <div className={`m2m-aura-field ${className}`}>
    {createElement("aura-input" as any, { ref, placeholder, label, className: "m2m-aura-input" })}
    <input ref={mirror} className="m2m-aura-mirror" tabIndex={-1} aria-hidden="true" name={name} type={type} required={required}
      minLength={minLength} maxLength={maxLength} pattern={pattern} autoComplete={autoComplete} value={value}
      onChange={(e) => setValue(e.target.value)} onFocus={() => (ref.current as any)?._input?.focus()} />
  </div>;
}

function useMirroredBoolean(tag: string, defaultChecked: boolean, onChange?: (checked: boolean) => void) {
  const [checked, setChecked] = useState(defaultChecked);
  const set = (next: boolean) => { setChecked(next); onChange?.(next); };
  return { checked, set, active: useAuraActive(tag) };
}

export function AuraCheckboxField({ name, value, required, defaultChecked = false, label, children, className = "", fallbackClassName = "mt-1", onChange }: {
  name?: string; value?: string; required?: boolean; defaultChecked?: boolean; label: string;
  children?: React.ReactNode; className?: string; fallbackClassName?: string; onChange?: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const mirror = useRef<HTMLInputElement | null>(null);
  const { checked, set, active } = useMirroredBoolean("aura-checkbox", defaultChecked, onChange);
  useEffect(() => {
    const el = ref.current as any;
    if (!el || !active) return;
    const handler = (e: Event) => { const d = (e as CustomEvent<{ index: number; checked: boolean }>).detail; if (d?.index === 0) set(d.checked); };
    el.addEventListener("change", handler);
    return () => el.removeEventListener("change", handler);
  });
  useEffect(() => {
    const el = ref.current as any;
    if (el && active && el.checked?.[0] !== checked) el.checked = [checked];
  }, [checked, active]);
  if (!active) {
    return <label className={`flex items-start gap-3 text-sm ${className}`}>
      <input type="checkbox" name={name} value={value} required={required} checked={checked} aria-label={label} className={fallbackClassName} onChange={(e) => set(e.target.checked)} />
      <span>{children}</span>
    </label>;
  }
  return <div className={`flex items-start gap-3 text-sm ${className}`}>
    {createElement("aura-checkbox" as any, { ref, bare: "", items: label, className: "m2m-aura-checkbox" })}
    <span className="min-w-0 flex-1 cursor-pointer pt-2" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) set(!checked); }}>{children}</span>
    <input ref={mirror} className="m2m-aura-mirror" type="checkbox" tabIndex={-1} aria-hidden="true" name={name} value={value} required={required}
      checked={checked} onChange={(e) => set(e.target.checked)} onFocus={() => (ref.current as any)?.shadowRoot?.querySelector("input")?.focus()} />
  </div>;
}

export function AuraToggleField({ name, value, defaultChecked = false, label, children, className = "", onChange }: {
  name?: string; value?: string; defaultChecked?: boolean; label: string;
  children?: React.ReactNode; className?: string; onChange?: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const { checked, set, active } = useMirroredBoolean("aura-toggle", defaultChecked, onChange);
  useEffect(() => {
    const el = ref.current as any;
    if (!el || !active) return;
    const handler = (e: Event) => set(!!(e as CustomEvent<boolean>).detail);
    el.addEventListener("change", handler);
    return () => el.removeEventListener("change", handler);
  });
  useEffect(() => {
    const el = ref.current as any;
    if (el && active && el.checked !== checked) el.checked = checked;
  }, [checked, active]);
  if (!active) {
    return <label className={`flex items-center gap-3 ${className}`}>
      <input type="checkbox" name={name} value={value} checked={checked} aria-label={label} onChange={(e) => set(e.target.checked)} />
      <span>{children}</span>
    </label>;
  }
  return <div className={`flex items-center gap-1 ${className}`}>
    {createElement("aura-toggle" as any, { ref, bare: "", label, className: "m2m-aura-toggle" })}
    <span className="min-w-0 flex-1 cursor-pointer" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) set(!checked); }}>{children}</span>
    {/* Unchecked boxes submit nothing, matching a native checkbox. */}
    <input type="checkbox" className="m2m-aura-mirror" tabIndex={-1} aria-hidden="true" name={name} value={value} checked={checked} onChange={(e) => set(e.target.checked)} />
  </div>;
}

export function AuraRadioGroup({ name, label, options, defaultValue, onChange, fallbackClassName = "", className = "" }: {
  name?: string; label: string; options: { value: string; label: string }[];
  defaultValue?: string; onChange?: (value: string) => void; fallbackClassName?: string; className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const active = useAuraActive("aura-radio") && options.length >= 2 && options.length <= 3;
  const [value, setValue] = useState(defaultValue ?? options[0]?.value ?? "");
  const optionKey = options.map((o) => `${o.value}:${o.label}`).join("|");
  useEffect(() => {
    const el = ref.current as any;
    const root = el?.shadowRoot as ShadowRoot | undefined;
    if (!root || !active) return;
    // The control ships three fixed gallery options; relabel/hide them to match this field.
    const rows = Array.from(root.querySelectorAll<HTMLLabelElement>(".radio label"));
    rows.forEach((row, i) => {
      const opt = options[i];
      const input = row.querySelector("input") as HTMLInputElement;
      row.hidden = !opt;
      input.disabled = !opt;
      if (!opt) return;
      row.dataset.el = opt.value;
      input.value = opt.value;
      const textNode = [...row.childNodes].reverse().find((n) => n.nodeType === Node.TEXT_NODE);
      if (textNode) textNode.textContent = opt.label; else row.append(opt.label);
    });
    el.value = value;
  }, [active, optionKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current as any;
    if (!el || !active) return;
    const handler = (e: Event) => { const v = String((e as CustomEvent<string>).detail); setValue(v); onChange?.(v); };
    el.addEventListener("change", handler);
    return () => el.removeEventListener("change", handler);
  }, [active, onChange]);
  if (!active) {
    return <select name={name} aria-label={label} value={value} className={fallbackClassName}
      onChange={(e) => { setValue(e.target.value); onChange?.(e.target.value); }}>
      {options.map((o) => <option key={o.value} value={o.value} className="text-black">{o.label}</option>)}
    </select>;
  }
  return <div className={`m2m-aura-field ${className}`}>
    {createElement("aura-radio" as any, { ref, label, className: "m2m-aura-radio" })}
    <input type="hidden" name={name} value={value} />
  </div>;
}

export function AuraTabs({ label, options, selected, onChange }: {
  label: string; options: string[]; selected: number; onChange: (index: number) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const active = useAuraActive("aura-tabs") && options.length >= 2 && options.length <= 3;
  useEffect(() => {
    const el = ref.current as any;
    const root = el?.shadowRoot as ShadowRoot | undefined;
    if (!root || !active) return;
    root.querySelector("[role=tablist]")?.setAttribute("aria-label", label);
    Array.from(root.querySelectorAll<HTMLElement>("[role=tab]")).forEach((tab, i) => { tab.hidden = i >= options.length; if (options[i]) tab.textContent = options[i]; });
  }, [active, label, options.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current as any;
    if (!el || !active) return;
    const handler = () => { const i = el.selected as number; if (i >= 0 && i !== selected) onChange(i); };
    el.addEventListener("change", handler);
    return () => el.removeEventListener("change", handler);
  }, [active, selected, onChange]);
  useEffect(() => {
    const el = ref.current as any;
    if (el && active && el.selected !== selected) el.selected = selected;
  }, [selected, active]);
  if (!active) {
    return <div role="tablist" aria-label={label} className="flex gap-2">
      {options.map((o, i) => <button key={o} type="button" role="tab" aria-selected={i === selected} onClick={() => onChange(i)}
        className={`btn ${i === selected ? "font-semibold [box-shadow:inset_4px_4px_9px_var(--lo),inset_-4px_-4px_9px_var(--hi)]" : ""}`}>{o}</button>)}
    </div>;
  }
  return createElement("aura-tabs" as any, { ref, tabs: options.join("|"), className: "m2m-aura-tabs" });
}
