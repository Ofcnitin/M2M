"use client";
import { createElement, useEffect, useRef } from "react";

type ButtonProps = {
  children: React.ReactNode; onClick?: () => boolean | void | Promise<boolean | void>;
  disabled?: boolean; type?: "button" | "submit" | "reset";
  variant?: "primary" | "secondary"; className?: string; title?: string;
};

/** Animated button; its impact is visual, while the supplied callback remains the real action. */
export function SakugaButton({ children, onClick, disabled, type = "button", variant, className, title }: ButtonProps) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !onClick) return;
    const handler = async () => {
      if (disabled) return;
      try {
        const succeeded = await onClick();
        if (succeeded === true) (el as any).done?.();
      } catch { /* The caller owns error handling; never show a success check on rejection. */ }
    };
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [onClick, disabled]);
  const control = createElement("sakuga-button" as any, {
    ref, type, disabled, variant: variant === "secondary" ? "secondary" : undefined,
    className, title, "data-m2m-control": "button"
  }, children);
  // The custom element forwards pointer/keyboard clicks, but its inner button is type=button.
  // Keep a native submitter in the form so Enter in a field still submits naturally.
  return type === "submit"
    ? <><button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" disabled={disabled} />{control}</>
    : control;
}

export function SakugaToastHost() {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const show = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      (ref.current as any)?.show?.(detail?.message ?? "Done");
    };
    addEventListener("m2m:toast", show);
    return () => removeEventListener("m2m:toast", show);
  }, []);
  return createElement("sakuga-toast" as any, {
    ref, duration: "3", className: "m2m-sakuga-toast", "aria-live": "polite"
  });
}

export function notifyM2M(message: string) {
  if (typeof window !== "undefined") dispatchEvent(new CustomEvent("m2m:toast", { detail: { message } }));
}

export function SakugaProgress({ value, label = "Progress" }: { value: number; label?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => { (ref.current as any)?.set?.(Math.max(0, Math.min(1, value))); }, [value]);
  return createElement("sakuga-progress" as any, { ref, label, className: "m2m-sakuga-progress" });
}

export function SakugaToggle({ label, checked, onChange, name }: {
  label: string; checked: boolean; onChange: (value: boolean) => void; name?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = () => onChange(!!el.checked);
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).checked = checked; }, [checked]);
  return createElement("sakuga-toggle" as any, { ref, label, name, checked: checked || undefined });
}

export function SakugaSlider({ label, value, min = 0, max = 100, step = 1, onChange, unit = "%" }: {
  label: string; value: number; min?: number; max?: number; step?: number; unit?: string; onChange: (value: number) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = () => onChange(Number(el.value));
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).value = String(value); }, [value]);
  return createElement("sakuga-slider" as any, { ref, label, min: String(min), max: String(max), step: String(step), value: String(value), unit });
}

export function SakugaCheckbox({ children, checked, onChange, name, value = "on" }: {
  children: React.ReactNode; checked: boolean; onChange: (value: boolean) => void; name?: string; value?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = () => onChange(!!el.checked);
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).checked = checked; }, [checked]);
  return createElement("sakuga-checkbox" as any, { ref, name, value, checked: checked || undefined }, children);
}

export function SakugaInput({ label, value, onChange, type = "text", placeholder, name }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; name?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const input = () => onChange(String(el.value ?? ""));
    el.addEventListener("input", input);
    return () => el.removeEventListener("input", input);
  }, [onChange]);
  useEffect(() => { if (ref.current && (ref.current as any).value !== value) (ref.current as any).value = value; }, [value]);
  return createElement("sakuga-input" as any, { ref, label, type, placeholder, name, value, className: "m2m-search-input" });
}

export function SakugaRadio({ label, options, value, onChange, name }: {
  label: string; options: Array<{ value: string; label: string }>; value: string; onChange: (value: string) => void; name?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = () => onChange(String(el.value));
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).value = value; }, [value]);
  return createElement("sakuga-radio" as any, { ref, label, name, value },
    ...options.map((option) => createElement("option", { key: option.value, value: option.value, selected: option.value === value }, option.label))
  );
}

export function SakugaTabs({ label, options, selected, onChange }: {
  label: string; options: string[]; selected: number; onChange: (index: number) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = (event: Event) => onChange(Number((event as CustomEvent).detail?.index ?? el.selected));
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).selected = selected; }, [selected]);
  return createElement("sakuga-tabs" as any, { ref, label, selected: String(selected) },
    ...options.map((option, index) => createElement("option", { key: option, value: String(index) }, option))
  );
}

export function SakugaRating({ value, onChange, disabled = false, label = "Rating" }: {
  value: number; onChange: (value: number) => void; disabled?: boolean; label?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    const change = () => onChange(Number(el.value));
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, [onChange]);
  useEffect(() => { if (ref.current) (ref.current as any).value = value; }, [value]);
  return createElement("sakuga-rating" as any, { ref, value: String(value), disabled: disabled || undefined, label });
}

export function SakugaTooltip({ text, label = "Help", children = "?" }: {
  text: string; label?: string; children?: React.ReactNode;
}) {
  return createElement("sakuga-tooltip" as any, { text, label }, children);
}
