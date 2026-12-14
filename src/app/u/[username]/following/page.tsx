import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { initials, profileImageUrl } from "@/lib/profile-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Following" };
const PAGE = 24;

export default async function Page(props: { params: Promise<{ username: string }>; searchParams: Promise<{ page?: string }> }) {
  const { username } = await props.params;
  const sp = await props.searchParams;
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const sb = supabaseServer();
  const { data: prof } = await sb.rpc("get_public_profile", { p_username: username });
  const p = prof as any;
  if (!p || p.restricted) notFound();
  if (!p.show_following) return <section className="neu mt-4 p-8 text-center text-mute">@{p.username} keeps who they follow private.</section>;
  const { data } = await sb.rpc("list_profile_follows", { p_username: username, p_kind: "following", p_limit: PAGE + 1, p_offset: (page - 1) * PAGE });
  const rows = (data ?? []) as any[];
  const more = rows.length > PAGE;
  return (
    <>
      <p className="mt-4 text-sm"><Link className="text-blue underline" href={`/u/${p.username}`}>← @{p.username}</Link></p>
      <h1 className="mt-2 text-2xl font-bold">Following</h1>
      {rows.length === 0 ? <p className="neu-in mt-4 p-8 text-center text-mute">Nobody here yet.</p> :
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">{rows.slice(0, PAGE).map((r) => (
          <li key={r.username}><Link href={`/u/${r.username}`} className="neu flex items-center gap-3 p-3">
            <span className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-wash">{profileImageUrl(r.avatar_url)
              ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={profileImageUrl(r.avatar_url)!} alt="" className="h-full w-full object-cover" />
              : <span className="flex h-full w-full items-center justify-center font-bold" aria-hidden>{initials(r.display_name)}</span>}</span>
            <span className="min-w-0"><span className="block truncate font-semibold">{r.display_name}</span><span className="block truncate text-xs text-mute">@{r.username} · {r.role}</span></span>
          </Link></li>))}</ul>}
      <div className="mt-5 flex gap-3">
        {page > 1 && <Link className="btn" href={`?page=${page - 1}`}>Previous</Link>}
        {more && <Link className="btn" href={`?page=${page + 1}`}>Next</Link>}
      </div>
    </>
  );
}
