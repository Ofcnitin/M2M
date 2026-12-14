import Link from "next/link";
import { PortalShell } from "@/components/portal/PortalShell";
import { href, requirePortal } from "@/lib/portal/auth";
import { SUPPORT_CATEGORIES, SUPPORT_STATUSES, categoryLabel, isCategory, isStatus, statusLabel } from "@/lib/support";

export const metadata = { title: "Support tickets" };
export const dynamic = "force-dynamic";
const PAGE = 25;
const ACTIVE = ["open", "in_progress", "waiting_for_user"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page(props: { searchParams: Promise<{ q?: string; category?: string; status?: string; page?: string }> }) {
  const sp = await props.searchParams;
  const { sb, role } = await requirePortal("support.read");
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const q = (sp.q ?? "").trim().slice(0, 80);
  let query: any = sb.from("support_tickets").select("id,subject,category,status,created_at,updated_at,staff_unread,profiles!support_tickets_user_id_fkey(username,display_name)", { count: "exact" });
  if (isStatus(sp.status)) query = query.eq("status", sp.status); else if (sp.status !== "all") query = query.in("status", ACTIVE);
  if (isCategory(sp.category)) query = query.eq("category", sp.category);
  if (q) {
    if (UUID.test(q)) query = query.eq("id", q);
    else query = query.ilike("subject", `%${q.replace(/[\\%_,()]/g, " ")}%`);
  }
  const { data, count } = await query.order("staff_unread", { ascending: false }).order("updated_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const rows = (data ?? []) as any[];
  const qs = (o: Record<string, string | number>) => { const u = new URLSearchParams({ ...(q ? { q } : {}), ...(sp.category ? { category: sp.category } : {}), ...(sp.status ? { status: sp.status } : {}), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) }); return `?${u}`; };
  return (
    <PortalShell role={role}>
            <h1 className="mt-2 text-2xl font-bold">Support tickets</h1>
      <form className="neu mt-4 flex flex-wrap items-end gap-3 p-4" method="get">
        <label className="text-sm">Search<input name="q" defaultValue={q} placeholder="Subject or ticket id" className="neu-in mt-1 block px-3 py-2" /></label>
        <label className="text-sm">Category<select name="category" defaultValue={sp.category ?? ""} className="neu-in mt-1 block px-3 py-2"><option value="">All</option>{SUPPORT_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-sm">Status<select name="status" defaultValue={sp.status ?? ""} className="neu-in mt-1 block px-3 py-2"><option value="">Active</option><option value="all">All</option>{SUPPORT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <button className="btn" type="submit">Filter</button>
      </form>
      <p className="mt-3 text-sm text-mute">{count ?? 0} ticket(s)</p>
      {rows.length === 0 ? <p className="neu-in mt-3 p-8 text-center text-mute">No tickets match.</p> : (
        <ul className="mt-3 space-y-2">{rows.map((t) => (
          <li key={t.id}><Link href={href(`/support/${t.id}`)} className="neu flex flex-wrap items-center gap-3 p-3">
            {t.staff_unread && <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-label="Needs attention" />}
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t.subject}</span>
              <span className="block text-xs text-mute">{categoryLabel(t.category)} · @{t.profiles?.username ?? "deleted"} · updated {new Date(t.updated_at).toLocaleString()}</span></span>
            <span className="rounded-full bg-blue2 px-3 py-1 text-xs font-semibold">{statusLabel(t.status)}</span></Link></li>))}</ul>)}
      <div className="mt-4 flex gap-3">{page > 1 && <Link className="btn" href={qs({ page: page - 1 })}>Previous</Link>}{(count ?? 0) > page * PAGE && <Link className="btn" href={qs({ page: page + 1 })}>Next</Link>}</div>
    </PortalShell>
  );
}
