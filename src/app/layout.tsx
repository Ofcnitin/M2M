import "./globals.css";
import Link from "next/link";
import { headers } from "next/headers";
import { PORTAL_HEADER } from "@/lib/portal/host";
import type { Metadata } from "next";
import { AuthNav } from "@/components/AuthNav";
import Script from "next/script";
import { AuraToastHost } from "@/components/AuraControls";
import { SearchControl } from "@/components/SearchControl";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PrimaryNav } from "@/components/PrimaryNav";
import { LiquidGlassDock } from "@/components/LiquidGlassDock";
import { LegalNotice } from "@/components/LegalNotice";
import { SupportBubble, SupportFooterLink } from "@/components/support/SupportBubble";
import { PrefsSync } from "@/components/PrefsSync";

export const metadata: Metadata = { title: { default: "M2M", template: "%s · M2M" }, description: "Read and publish independent comics." };

const THEME_INIT = `try{var d=document.documentElement,s=localStorage;var t=s.getItem("m2m-theme");if(t==="dark"||t==="light")d.dataset.theme=t;if(s.getItem("m2m-motion")==="reduce")d.dataset.motion="reduce";if(s.getItem("m2m-contrast")==="high")d.dataset.contrast="high";var f=s.getItem("m2m-brand-font");if(/^[1-9]$/.test(f))d.dataset.brandFont=f;var v=s.getItem("m2m-accent-vars");if(v){var a=v.split("|"),n=["--u-blue-l","--u-wash-l","--u-ink-l","--u-blue-d","--u-wash-d","--u-ink-d"];if(a.length===6&&a.every(function(x){return /^#[0-9a-f]{6}$/.test(x)})){a.forEach(function(x,i){d.style.setProperty(n[i],x)});d.dataset.accent="custom"}}}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The admin portal (set by middleware on the admin host only) gets a bare shell: no public header, footer, support bubble, legal notice or Aura/Sakuga scripts.
  if ((await headers()).get(PORTAL_HEADER) === "1") {
    return (
      <html lang="en" suppressHydrationWarning>
        <body className="font-sans antialiased"><Script id="m2m-theme-init" strategy="beforeInteractive">{THEME_INIT}</Script>{children}</body>
      </html>
    );
  }
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <Script id="m2m-theme-init" strategy="beforeInteractive">{THEME_INIT}</Script>
        <Script src="/sakuga-vfx/button.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/toggle.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/slider.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/checkbox.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/radio.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/input.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/tabs.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/progress.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/rating.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/toast.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/tooltip.js" strategy="beforeInteractive" />
        <Script src="/sakuga-vfx/m2m-skin.js" strategy="beforeInteractive" />
        <Script src="/aura-clash/loader.js" strategy="afterInteractive" />
        <AuraToastHost />
        <header className="m2m-header mx-auto max-w-6xl px-5 py-5">
          <div className="m2m-header-row">
            <Link href="/" className="brand-name neu-sm px-4 py-2 text-xl font-bold tracking-tight">M<span className="text-accent">2</span>M</Link>
            <div className="m2m-header-actions"><AuthNav /><ThemeToggle /></div>
          </div>
          <PrimaryNav />
          <SearchControl />
        </header>
        <main className="mx-auto max-w-6xl px-5 pb-24">{children}</main>
        <LegalNotice />
        <SupportBubble />
        <PrefsSync />
        <LiquidGlassDock />
        <footer className="m2m-footer mx-auto flex max-w-6xl flex-wrap gap-4 px-5 text-xs text-mute">
          <Link href="/privacy" className="underline">Privacy</Link>
          <Link href="/terms" className="underline">Terms</Link>
          <Link href="/guidelines" className="underline">Guidelines</Link>
          <Link href="/copyright" className="underline">Copyright</Link>
          <Link href="/age" className="underline">Mature content (18+)</Link>
          <SupportFooterLink />
        </footer>
      </body>
    </html>
  );
}
