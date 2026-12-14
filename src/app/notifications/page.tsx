import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { describe, type Notif } from "@/lib/notifications";
import { timeAgo } from "@/lib/format";
import { MarkRead } from "@/components/MarkRead";

export const metadata = { title: "Notifications" };

export default async function Notifications() {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/notifications");
  const { data } = await sb.from("notifications")
    .select("id,type,read_at,created_at,series_id,chapter_id,actor:profiles!actor_id(display_name),series(slug,title),chapters(chapter_number)")
    .order("created_at", { ascending: false }).limit(50);
  const list = (data as unknown as Notif[]) ?? [];
  const unread = list.some((n) => !n.read_at);
  return (
    <>
      <h1 className="mb-6 mt-4 text-3xl font-bold tracking-tight">Notifications</h1>
      <MarkRead unread={unread} />
      {list.length ? (
        <ul className="grid gap-3">{list.map((n) => {
          const d = describe(n);
          return (
            <li key={n.id}><Link href={d.href} className="neu-sm flex items-start justify-between gap-4 px-5 py-4 text-sm">
              <span className="flex items-start gap-3">
                {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky" aria-label="New" />}
                <span className={n.read_at ? "text-mute" : "font-semibold"}>{d.text}</span>
              </span>
              <time dateTime={n.created_at} className="shrink-0 text-xs text-mute">{timeAgo(n.created_at)}</time></Link></li>);
        })}</ul>
      ) : <p className="neu-in p-10 text-center text-mute">You&apos;re all caught up. Follow creators or add series to your library to hear about new chapters.</p>}
      <p className="mt-8 text-sm text-mute">Choose which notifications you receive in <Link href="/settings#notifications" className="underline">Settings</Link>.</p>
      <p className="mt-6 text-xs text-mute">Notifications are kept for 90 days.</p>
    </>
  );
}
