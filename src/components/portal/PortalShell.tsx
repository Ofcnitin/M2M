import Link from "next/link";
import { redirect } from "next/navigation";
import { href, requirePortal } from "@/lib/portal/auth";
import { roleHas, type PortalRole } from "@/lib/portal/perms";

const NAV: [string, string, string][] = [["/", "Overview", "portal.access"], ["/moderation", "Moderation", "moderation.review"], ["/support", "Support", "support.read"], ["/audit", "Audit log", "audit.read"], ["/admins", "Admins", "admins.manage"]];

/** Common frame for authenticated portal pages. Navigation is hidden by role here and enforced again by requirePortal() on every page/action. */
export async function PortalShell({ role, children }: { role: PortalRole; children: React.ReactNode }) {
  async function logout() { "use server"; const { sb } = await requirePortal(); await sb.auth.signOut(); redirect(href("/login")); }
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16">
      <header className="flex flex-wrap items-center gap-3 py-5">
        <span className="neu-sm px-4 py-2 text-lg font-bold">M2M <span className="text-accent">Admin</span></span>
        <nav className="flex gap-2 overflow-x-auto text-sm" aria-label="Admin">{NAV.filter(([, , p]) => roleHas(role, p)).map(([h, l]) => <Link key={h} href={href(h)} className="btn">{l}</Link>)}</nav>
        <span className="ml-auto text-xs text-mute">{role.replace("_", " ")}</span>
        <form action={logout}><button className="btn text-sm" type="submit">Sign out</button></form>
      </header>
      <main>{children}</main>
    </div>
  );
}
