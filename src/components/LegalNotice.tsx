"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const KEY = "m2m-notice-v1";

/**
 * Signed-out visitors can keep reading: a dismissible notice points to the documents instead of blocking them.
 * It is NOT consent evidence. Signing in or registering goes through the server-side gate at /welcome.
 */
export function LegalNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(KEY) === "1"; } catch { /* ignore */ }
    if (dismissed) return;
    let cancelled = false;
    supabaseBrowser().auth.getUser().then(({ data }) => { if (!cancelled && !data.user) setShow(true); });
    return () => { cancelled = true; };
  }, []);
  if (!show) return null;
  return (
    <aside role="region" aria-label="Terms and privacy notice" className="neu-sm fixed left-4 z-40 max-w-xs p-4 text-xs leading-relaxed" style={{ bottom: "var(--dock-clear)" }}>
      <p>By using M2M you agree to our <Link href="/terms" className="underline">Terms</Link>, <Link href="/privacy" className="underline">Privacy Policy</Link> and <Link href="/guidelines" className="underline">Community Guidelines</Link>. You&apos;ll be asked to accept them when you sign in.</p>
      <button type="button" className="btn mt-3" onClick={() => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } setShow(false); }}>Got it</button>
    </aside>
  );
}
