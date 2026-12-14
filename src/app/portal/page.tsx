import Link from "next/link";
import { PortalShell } from "@/components/portal/PortalShell";
import { href, requirePortal } from "@/lib/portal/auth";
import { roleHas } from "@/lib/portal/perms";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { sb, role } = await requirePortal("portal.access");
  const can = (p: string) => roleHas(role, p);
  const [reports, tickets, unread] = await Promise.all([
    can("moderation.review") ? sb.from("reports").select("id", { count: "exact", head: true }).in("status", ["open", "reviewing"]) : null,
    can("support.read") ? sb.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress", "waiting_for_user"]) : null,
    can("support.read") ? sb.from("support_tickets").select("id", { count: "exact", head: true }).eq("staff_unread", true).neq("status", "closed") : null,
  ]);
  const cards: [string, string, number | null | undefined, boolean][] = [
    ["Open reports", "/moderation", reports?.count, !!reports], ["Active support tickets", "/support", tickets?.count, !!tickets], ["Tickets needing attention", "/support", unread?.count, !!unread],
  ];
  return (
    <PortalShell role={role}>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Overview</h1>
      <ul className="grid gap-4 sm:grid-cols-3">{cards.filter(([, , , show]) => show).map(([label, to, n]) => (
        <li key={label}><Link href={href(to)} className="neu block p-5"><span className="block text-3xl font-bold">{n ?? "—"}</span><span className="text-sm text-mute">{label}</span></Link></li>))}</ul>
    </PortalShell>
  );
}
