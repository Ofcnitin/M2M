import Link from "next/link";
import { PortalShell } from "@/components/portal/PortalShell";
import { href, requirePortal } from "@/lib/portal/auth";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";
const PAGE = 50;

export default async function Page(props: { searchParams: Promise<{ page?: string; action?: string }> }) {
  const sp = await props.searchParams;
  const { sb, role } = await requirePortal("audit.read");
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const action = (sp.action ?? "").replace(/[^a-z0-9_]/gi, "").slice(0, 60);
  let q: any = sb.from("admin_audit_log").select("id,actor_id,actor_role,action,target_type,target_id,detail,ip,created_at", { count: "exact" });
  if (action) q = q.ilike("action", `${action}%`);
  const { data, count } = await q.order("id", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const rows = (data ?? []) as any[];
  return (
    <PortalShell role={role}>
      <h1 className="mb-4 text-2xl font-bold">Audit log</h1>
      <form className="neu mb-4 flex items-end gap-3 p-4" method="get"><label className="text-sm">Action starts with<input name="action" defaultValue={action} className="neu-in mt-1 block px-3 py-2" /></label><button className="btn" type="submit">Filter</button></form>
      <p className="mb-2 text-sm text-mute">{count ?? 0} entries (append-only)</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-mute"><tr><th className="p-2">Time</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th><th>Detail</th></tr></thead>
        <tbody>{rows.map((r) => (<tr key={r.id} className="border-t border-[var(--lo)] align-top"><td className="whitespace-nowrap p-2">{new Date(r.created_at).toLocaleString()}</td><td>{r.actor_role ?? "system"} <span className="text-mute">{r.actor_id?.slice(0, 8)}</span></td>
          <td className="font-medium">{r.action}</td><td>{r.target_type} {r.target_id?.slice(0, 12)}</td><td>{r.ip}</td><td className="max-w-[18rem] break-words text-mute">{Object.keys(r.detail ?? {}).length ? JSON.stringify(r.detail) : ""}</td></tr>))}</tbody></table></div>
      <div className="mt-4 flex gap-3">{page > 1 && <Link className="btn" href={`${href("/audit")}?page=${page - 1}${action ? `&action=${action}` : ""}`}>Newer</Link>}{(count ?? 0) > page * PAGE && <Link className="btn" href={`${href("/audit")}?page=${page + 1}${action ? `&action=${action}` : ""}`}>Older</Link>}</div>
    </PortalShell>
  );
}
