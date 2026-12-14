import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PortalShell } from "@/components/portal/PortalShell";
import { href, portalAudit, requirePortal } from "@/lib/portal/auth";
import { SUPPORT_STATUSES, categoryLabel, isStatus, statusLabel, supportErrorMessage } from "@/lib/support";

export const metadata = { title: "Support ticket" };
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;

async function reply(fd: FormData) {
  "use server";
  const { sb } = await requirePortal("support.reply");
  const id = String(fd.get("id")); const st = String(fd.get("status") ?? "");
  if (!UUID.test(id)) notFound();
  const { error } = await sb.rpc("staff_reply_support", { p_ticket: id, p_body: String(fd.get("body") ?? ""), p_internal: fd.get("internal") === "on", p_status: isStatus(st) ? st : null });
  if (error) redirect(`${href(`/support/${id}`)}?error=${encodeURIComponent(supportErrorMessage(error))}`);
  await portalAudit(sb, "support_update", "ticket", id); revalidatePath(`/portal/support/${id}`); redirect(`${href(`/support/${id}`)}?ok=1`);
}
async function setStatus(fd: FormData) {
  "use server";
  const { sb } = await requirePortal("support.reply");
  const id = String(fd.get("id")); const st = String(fd.get("status"));
  if (!UUID.test(id) || !isStatus(st)) notFound();
  const { error } = await sb.rpc("staff_set_support_status", { p_ticket: id, p_status: st });
  if (error) redirect(`${href(`/support/${id}`)}?error=${encodeURIComponent(supportErrorMessage(error))}`);
  await portalAudit(sb, "support_update", "ticket", id); revalidatePath(`/portal/support/${id}`); redirect(`${href(`/support/${id}`)}?ok=1`);
}

export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await props.params; const sp = await props.searchParams;
  if (!UUID.test(id)) notFound();
  const { sb, role } = await requirePortal("support.read");
  const { data: t } = await sb.from("support_tickets").select("id,subject,category,status,created_at,updated_at,closed_at,user_id,assigned_to").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: u }, { data: msgs }, { data: atts }, { data: events }, { data: prior }] = await Promise.all([
    sb.from("profiles").select("username,display_name,role,created_at,suspended").eq("id", t.user_id).maybeSingle(),
    sb.from("support_messages").select("id,author_kind,body,internal,created_at").eq("ticket_id", id).order("created_at"),
    sb.from("support_attachments").select("id,message_id,file_name,mime_type,size_bytes").eq("ticket_id", id),
    sb.from("support_events").select("id,event,detail,created_at").eq("ticket_id", id).order("created_at"),
    sb.from("support_tickets").select("id,subject,status").eq("user_id", t.user_id).neq("id", id).order("created_at", { ascending: false }).limit(5),
  ]);
  await sb.rpc("staff_mark_support_read", { p_ticket: id });
  return (
    <PortalShell role={role}>
      <p className="text-sm"><Link className="text-blue underline" href={href("/support")}>← All tickets</Link></p>
      <h1 className="mt-2 text-2xl font-bold">{t.subject}</h1>
      <p className="text-sm text-mute">{categoryLabel(t.category)} · <strong>{statusLabel(t.status)}</strong> · opened {new Date(t.created_at).toLocaleString()}</p>
      {sp.ok && <p role="status" className="neu-in mt-3 p-3 text-green-600">Saved.</p>}
      {sp.error && <p role="alert" className="neu-in mt-3 p-3 text-red-500">{sp.error}</p>}
      <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <ul className="space-y-3">{(msgs ?? []).map((m: any) => (
            <li key={m.id} className={`rounded-2xl p-4 text-sm ${m.internal ? "border border-dashed border-[var(--mute)]" : m.author_kind === "staff" ? "neu-in" : "neu"}`}>
              <p className="text-xs text-mute">{m.internal ? "Internal note (hidden from user)" : m.author_kind === "staff" ? "Staff" : "User"} · {new Date(m.created_at).toLocaleString()}</p>
              <p className="mt-1 whitespace-pre-line break-words">{m.body}</p>
              {(atts ?? []).filter((a: any) => a.message_id === m.id).map((a: any) => <a key={a.id} className="mt-1 block text-xs text-blue underline" target="_blank" rel="noopener noreferrer" href={href(`/support/attachment/${a.id}`)}>📎 {a.file_name} ({Math.ceil(a.size_bytes / 1024)} KB)</a>)}
            </li>))}</ul>
          <form action={reply} className="neu space-y-3 p-4"><input type="hidden" name="id" value={id} />
            <label className="block text-sm">Reply<textarea name="body" rows={4} maxLength={5000} required className="neu-in mt-1 w-full px-3 py-2" /></label>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="internal" /> Internal note only</label>
              <label>Then set status <select name="status" defaultValue="" className="neu-in ml-1 px-2 py-1"><option value="">(auto)</option>{SUPPORT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <button className="btn font-semibold" type="submit">Send</button></div></form>
        </div>
        <aside className="space-y-4 text-sm">
          <section className="neu p-4" aria-labelledby="usr"><h2 id="usr" className="font-semibold">User</h2>
            {u ? <dl className="mt-2 space-y-1"><div><dt className="inline text-mute">Name: </dt><dd className="inline">{u.display_name}</dd></div>
              <div><dt className="inline text-mute">Username: </dt><dd className="inline">@{u.username}</dd></div><div><dt className="inline text-mute">Type: </dt><dd className="inline">{u.role}</dd></div>
              <div><dt className="inline text-mute">Joined: </dt><dd className="inline">{new Date(u.created_at).toLocaleDateString()}</dd></div>
              {u.suspended && <div className="text-red-500">Account suspended</div>}</dl> : <p className="text-mute">Account deleted.</p>}
            {prior && prior.length > 0 && <><h3 className="mt-3 font-medium">Other tickets</h3><ul className="mt-1 space-y-1">{prior.map((p: any) => <li key={p.id}><Link className="text-blue underline" href={href(`/support/${p.id}`)}>{p.subject}</Link> <span className="text-mute">({statusLabel(p.status)})</span></li>)}</ul></>}</section>
          <form action={setStatus} className="neu space-y-2 p-4"><input type="hidden" name="id" value={id} /><label className="block font-semibold" htmlFor="st">Status</label>
            <select id="st" name="status" defaultValue={t.status} className="neu-in w-full px-2 py-2">{SUPPORT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn w-full" type="submit">Update status</button></form>
          <section className="neu p-4" aria-labelledby="hist"><h2 id="hist" className="font-semibold">History</h2>
            <ol className="mt-2 space-y-1 text-xs">{(events ?? []).map((e: any) => <li key={e.id}><span className="text-mute">{new Date(e.created_at).toLocaleString()}</span> {e.event}{e.event === "status" ? `: ${statusLabel(e.detail?.from)} → ${statusLabel(e.detail?.to)}` : ""}</li>)}</ol></section>
        </aside>
      </div>
    </PortalShell>
  );
}
