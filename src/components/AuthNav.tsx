"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { NotificationBell } from "./NotificationBell";

export function AuthNav() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const sb = supabaseBrowser();
    sb.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setEmail(s?.user.email ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  if (email === undefined) return null;
  return email ? (
    <>
      <NotificationBell />
      <button type="button" className="btn m2m-icon-btn" aria-label="Sign out" title="Sign out" onClick={async () => { await supabaseBrowser().auth.signOut(); router.push("/"); router.refresh(); }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
      </button>
    </>
  ) : <Link href="/login" className="btn">Sign in</Link>;
}
