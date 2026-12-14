"use client";
import { useEffect, useState } from "react";
import { AuraToggleField } from "@/components/AuraControls";
import { effectiveTheme, readThemePref, setThemePref } from "@/lib/theme";

const isOsDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;

/** Header dark/light switch. Shows the effective theme (so "System" reads correctly) and picks an explicit theme when flipped. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    const sync = () => setTheme(effectiveTheme(readThemePref(), isOsDark()));
    sync();
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", sync);
    window.addEventListener("m2m:theme", sync);
    return () => { mq?.removeEventListener?.("change", sync); window.removeEventListener("m2m:theme", sync); };
  }, []);
  if (!theme) return <span className="m2m-theme" aria-hidden="true" style={{ width: 84, height: 28 }} />;
  return (
    <div className="m2m-theme">
      {/* key remounts the control when the effective theme changes from elsewhere (Settings page, OS) so it never shows a stale state */}
      <AuraToggleField key={theme} label="Dark theme" defaultChecked={theme === "dark"} onChange={(dark) => { if ((dark ? "dark" : "light") !== theme) setThemePref(dark ? "dark" : "light"); }}>Dark</AuraToggleField>
    </div>
  );
}
