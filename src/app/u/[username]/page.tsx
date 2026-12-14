import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { hideMature, type SupabaseLike } from "@/lib/age";
import { getDiscoveryPrefs, matureVisibleInDiscovery, filterExcludedWarnings } from "@/lib/discovery";
import { coverUrlForSeries } from "@/lib/cdn";
import { SeriesCard } from "@/components/SeriesCard";
import { FollowButton } from "@/components/FollowButton";
import { AuraCopyLink } from "@/components/AuraControls";
import { formatCount, initials, joinedLabel, parseTab, profileImageUrl, type ProfileTab } from "@/lib/profile-view";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await props.params;
  const { data } = await supabaseServer().rpc("get_public_profile", { p_username: username });
  const p = data as any;
  return p && !p.restricted ? { title: `${p.display_name} (@${p.username})`, description: p.headline ?? p.biography?.slice(0, 160) ?? undefined } : { title: "Profile", robots: { index: false } };
}

function Tile({ s }: { s: any }) {
  const cover = coverUrlForSeries(s);
  return (
    <Link href={`/series/${s.slug}`} className="neu block p-2.5">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-wash">
        {cover && /* eslint-disable-next-line @next/next/no-img-element */ <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
        {s.content_rating === "mature" && <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white">18+</span>}
      </div>
      <h3 className="mt-2.5 truncate px-1 text-sm font-semibold">{s.title}</h3>
      {s.status && <p className="px-1 pb-1 text-xs capitalize text-mute">{String(s.status).replace(/_/g, " ")}</p>}
    </Link>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="neu-in p-8 text-center text-mute">{children}</p>;

export default async function ProfilePage(props: { params: Promise<{ username: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { username } = await props.params;
  const sp = await props.searchParams;
  const sb = supabaseServer();
  const { data } = await sb.rpc("get_public_profile", { p_username: username });
  const p = data as any;
  if (!p) notFound();
  if (p.restricted) {
    return <section className="neu mt-4 p-8 text-center"><h1 className="text-2xl font-bold">@{p.username}</h1>
      <p className="mt-2 text-mute">{p.visibility === "members" ? "This profile is only visible to signed-in members." : "This profile is private."}</p></section>;
  }
  const isCreator = p.role === "creator" && !!p.creator;
  const tab: ProfileTab = parseTab(sp.tab, isCreator);
  const avatar = profileImageUrl(p.avatar_url), banner = profileImageUrl(p.banner_url);
  const { data: coll } = await sb.rpc("get_profile_collections", { p_username: p.username });
  const c = (coll ?? {}) as any;

  let series: any[] = [];
  if (isCreator) {
    const prefs = await getDiscoveryPrefs(sb as unknown as SupabaseLike);
    let q: any = sb.from("series").select("id,slug,title,cover_url,content_format,content_rating,content_warnings,rating_avg,rating_count,publication_status,profiles(display_name)").eq("creator_id", p.id).eq("visibility", "published");
    q = hideMature(q, matureVisibleInDiscovery(prefs.eligible, prefs.showMature));
    const { data: rows } = await q.order("updated_at", { ascending: false });
    series = filterExcludedWarnings((rows ?? []) as any[], prefs.excludedWarnings);
  }

  const base = `/u/${p.username}`;
  const tabs: [ProfileTab, string, number | null][] = [
    ["overview", "Overview", null],
    ...(isCreator ? [["comics", "Comics", series.length] as [ProfileTab, string, number]] : []),
    ["activity", "Activity", null], ["lists", "Lists", Array.isArray(c.lists) ? c.lists.length : null],
    ["favourites", "Favourites", null], ["about", "About", null],
  ];
  const links = Object.entries((p.creator?.social_links ?? {}) as Record<string, string>);

  const About = (
    <section className="neu p-5" aria-labelledby="about-h">
      <h2 id="about-h" className="text-lg font-semibold">About</h2>
      {p.biography ? <p className="mt-3 whitespace-pre-line text-mute">{p.biography}</p> : <p className="mt-3 text-mute">No bio yet.</p>}
      <ul className="mt-4 space-y-2 text-sm">
        {p.location && <li className="text-mute">📍 {p.location}</li>}
        {p.creator?.portfolio_url && <li><a className="text-blue underline" rel="noopener noreferrer nofollow ugc" target="_blank" href={p.creator.portfolio_url}>Portfolio</a></li>}
        {links.map(([k, v]) => <li key={k}><a className="text-blue underline" rel="noopener noreferrer nofollow ugc" target="_blank" href={v}>{k}</a></li>)}
      </ul>
    </section>
  );

  const Activity = c.activity === undefined
    ? <Empty>{p.is_self ? "Turn on reading activity in Edit Profile to show it here." : "This reader keeps their reading activity private."}</Empty>
    : c.activity.length === 0 ? <Empty>No reading activity yet.</Empty>
    : <ul className="space-y-3">{c.activity.map((a: any) => (
        <li key={a.series_id} className="neu flex items-center gap-3 p-3">
          <Link href={`/series/${a.slug}`} className="font-semibold">{a.title}</Link>
          <span className="text-xs text-mute">{a.completed ? "Finished latest chapter" : "Currently reading"}</span>
          <Link href={`/read/${a.chapter_id}`} className="btn ml-auto">Continue</Link>
        </li>))}</ul>;

  return (
    <>
      <section className="neu mt-4 overflow-hidden p-0">
        <div className="relative h-32 bg-wash sm:h-44">
          {banner && /* eslint-disable-next-line @next/next/no-img-element */ <img src={banner} alt="" className="h-full w-full object-cover" />}
          {p.is_self && <Link href="/settings/profile#banner" className="btn absolute right-3 top-3 text-sm">Edit Banner</Link>}
        </div>
        <div className="px-4 pb-5 sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="-mt-12 h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-[var(--bg)] bg-wash sm:-mt-16 sm:h-32 sm:w-32">
              {avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={avatar} alt={`${p.display_name}'s avatar`} className="h-full w-full object-cover" />
                : <span className="flex h-full w-full items-center justify-center text-3xl font-bold" aria-hidden>{initials(p.display_name)}</span>}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
                <span className="truncate">{p.display_name}</span>
                {p.creator?.verified && <span title="Verified creator" aria-label="Verified creator" className="text-blue">✔</span>}
              </h1>
              <p className="text-sm text-mute">@{p.username}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                {isCreator && <span className="rounded-full bg-blue2 px-3 py-1 font-semibold">Creator</span>}
                <span className="rounded-full bg-blue2 px-3 py-1 font-semibold">Reader</span>
              </div>
              {p.headline && <p className="mt-2 text-sm">{p.headline}</p>}
              <p className="mt-1 text-xs text-mute">Joined {joinedLabel(p.created_at)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {p.is_self ? <Link href="/settings/profile" className="btn">Edit Profile</Link> : <FollowButton creatorId={p.id} initialFollowing={p.viewer_follows} />}
              <AuraCopyLink path={base} label="Copy profile link" />
            </div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
            <Link href={`${base}/followers`} className="neu-in p-3"><dt className="text-xs text-mute">Followers</dt><dd className="text-lg font-bold">{formatCount(p.follower_count)}</dd></Link>
            {p.show_following ? <Link href={`${base}/following`} className="neu-in p-3"><dt className="text-xs text-mute">Following</dt><dd className="text-lg font-bold">{formatCount(p.following_count)}</dd></Link>
              : <div className="neu-in p-3"><dt className="text-xs text-mute">Following</dt><dd className="text-lg font-bold">—</dd></div>}
            {isCreator && <><div className="neu-in p-3"><dt className="text-xs text-mute">Series</dt><dd className="text-lg font-bold">{formatCount(p.creator.series_count)}</dd></div>
              <div className="neu-in p-3"><dt className="text-xs text-mute">Chapters</dt><dd className="text-lg font-bold">{formatCount(p.creator.chapter_count)}</dd></div></>}
          </dl>
        </div>
      </section>

      <nav aria-label="Profile sections" className="mt-5 flex gap-2 overflow-x-auto pb-1">
        {tabs.map(([key, label, n]) => (
          <Link key={key} href={key === "overview" ? base : `${base}?tab=${key}`} aria-current={tab === key ? "page" : undefined}
            className={`btn whitespace-nowrap ${tab === key ? "font-bold" : ""}`}>{label}{n != null && <span className="ml-1 text-xs text-mute">{n}</span>}</Link>
        ))}
      </nav>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {(tab === "overview" || tab === "comics") && isCreator && (
            <section aria-labelledby="ps-h">
              <div className="mb-3 flex items-center justify-between"><h2 id="ps-h" className="text-lg font-semibold">Published Series</h2>
                {tab === "overview" && series.length > 4 && <Link className="text-sm text-blue" href={`${base}?tab=comics`}>See all →</Link>}</div>
              {series.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">{(tab === "overview" ? series.slice(0, 4) : series).map((s) => <SeriesCard key={s.slug} s={s} />)}</div>
                : <Empty>No published series yet.</Empty>}
              {p.creator?.slug && <p className="mt-3 text-sm"><Link className="text-blue underline" href={`/creator/${p.creator.slug}`}>Creator page</Link></p>}
            </section>
          )}
          {tab === "overview" && (
            <section aria-labelledby="ra-h"><div className="mb-3 flex items-center justify-between"><h2 id="ra-h" className="text-lg font-semibold">Reading Activity</h2>
              {c.activity?.length > 0 && <Link className="text-sm text-blue" href={`${base}?tab=activity`}>See all →</Link>}</div>
              {c.activity === undefined ? <Empty>{p.is_self ? "Reading activity is private. Enable it in Edit Profile." : "Reading activity is private."}</Empty>
                : c.activity.length === 0 ? <Empty>No reading activity yet.</Empty>
                : <ul className="space-y-3">{c.activity.slice(0, 1).map((a: any) => (<li key={a.series_id} className="neu flex items-center gap-3 p-3">
                    <div><p className="text-xs text-mute">Currently reading</p><Link href={`/series/${a.slug}`} className="font-semibold">{a.title}</Link></div>
                    <Link href={`/read/${a.chapter_id}`} className="btn ml-auto">Continue</Link></li>))}</ul>}
            </section>
          )}
          {tab === "activity" && <section aria-label="Reading activity">{Activity}</section>}
          {tab === "lists" && (c.lists === undefined ? <Empty>{p.is_self ? "Turn on reading lists in Edit Profile to show them here." : "This reader keeps their lists private."}</Empty>
            : c.lists.length === 0 ? <Empty>No lists yet.</Empty>
            : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">{c.lists.map((s: any) => <Tile key={s.id} s={s} />)}</div>)}
          {tab === "favourites" && (c.favourites === undefined ? <Empty>{p.is_self ? "Turn on favourites in Edit Profile to show them here." : "Favourites are private."}</Empty>
            : c.favourites.length === 0 ? <Empty>No favourites yet.</Empty>
            : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">{c.favourites.map((s: any) => <Tile key={s.id} s={s} />)}</div>)}
          {tab === "about" && About}
          {p.is_self && ["activity", "lists", "favourites"].includes(tab) && <p className="text-xs text-mute">Only you can see this unless you make it public in Edit Profile.</p>}
        </div>
        {tab !== "about" && <aside className="space-y-5">{About}</aside>}
      </div>
    </>
  );
}
