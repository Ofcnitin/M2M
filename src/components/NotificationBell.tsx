"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export function NotificationBell() {
  const path = usePathname();
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    const { count } = await supabaseBrowser().from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    setN(count ?? 0);
  }, []);
  useEffect(() => { load(); }, [load, path]);
  useEffect(() => {
    const t = setInterval(load, 60_000);
    addEventListener("m2m:notifications", load);
    return () => { clearInterval(t); removeEventListener("m2m:notifications", load); };
  }, [load]);
  return (
    <Link href="/notifications" className="btn m2m-icon-btn relative" aria-label={n ? `Notifications, ${n} unread` : "Notifications"} title="Notifications">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
      {n > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[1.25rem] rounded-full bg-sky px-1.5 py-0.5 text-center text-xs font-semibold leading-none text-black">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}
