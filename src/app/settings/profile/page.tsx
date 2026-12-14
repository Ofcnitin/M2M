import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { parseProfileInput, BIOGRAPHY_MAX, DISPLAY_NAME_MAX } from "@/lib/profile-input";
import { parseSocialLinks } from "@/lib/profile-media";
import { usernameErrorMessage, validateUsernameSyntax } from "@/lib/username";
import { profileImageUrl } from "@/lib/profile-view";
import { ProfileImages, UsernameField } from "@/components/ProfileEditor";

type MyProfile = {
  username: string; display_name: string; biography: string | null; avatar_url: string | null; banner_url: string | null; headline: string | null; location: string | null;
  profile_visibility: "public" | "members" | "private"; show_reading_activity: boolean; show_reading_lists: boolean; show_favourites: boolean; show_following: boolean;
};

export const metadata = { title: "Edit profile" };
export const dynamic = "force-dynamic";
const VIS = ["public", "members", "private"] as const;

async function requireUser() {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/settings/profile");
  return { sb, user };
}
const back = (q: string) => redirect(`/settings/profile?${q}`);

async function save(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const parsed = parseProfileInput(fd.get("display_name"), fd.get("biography"));
  if (!parsed.ok) back(`error=${encodeURIComponent(parsed.error)}`);
  const headline = String(fd.get("headline") ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const location = String(fd.get("location") ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  const vis = String(fd.get("profile_visibility"));
  const row: Record<string, unknown> = {
    display_name: (parsed as any).display_name, biography: (parsed as any).biography, headline, location,
    profile_visibility: (VIS as readonly string[]).includes(vis) ? vis : "public",
    show_reading_activity: fd.get("show_reading_activity") === "on", show_reading_lists: fd.get("show_reading_lists") === "on",
    show_favourites: fd.get("show_favourites") === "on", show_following: fd.get("show_following") === "on",
  };
  const { data: cur } = await sb.from("profiles").select("username").eq("id", user.id).single();
  const wanted = String(fd.get("username") ?? "").trim();
  if (cur && wanted && wanted.toLowerCase().replace(/^@/, "") !== cur.username) {
    const syn = validateUsernameSyntax(wanted);
    if (!syn.ok) back(`error=${encodeURIComponent(syn.error)}`);
    row.username = (syn as any).username;
  }
  // RLS limits this to the caller's row; profiles_identity_guard enforces username rules, the 30-day cooldown and counter/key integrity.
  const { error } = await sb.from("profiles").update(row).eq("id", user.id);
  if (error) back(`error=${encodeURIComponent(row.username ? usernameErrorMessage(error) : "Could not save your profile. Please try again.")}`);
  // Creator-only fields (verification is not writable here: creator_profiles_guard pins it).
  const { data: cp } = await sb.from("creator_profiles").select("user_id").eq("user_id", user.id).maybeSingle();
  if (cp) {
    const links = parseSocialLinks(Object.fromEntries(["Website", "YouTube", "GitHub", "X", "Instagram"].map((k) => [k, String(fd.get(`link_${k}`) ?? "").trim()]).filter(([, v]) => v)));
    if (!links.ok) back(`error=${encodeURIComponent(links.error)}`);
    const portfolio = String(fd.get("portfolio_url") ?? "").trim();
    const pf = portfolio ? parseSocialLinks({ Portfolio: portfolio }) : { ok: true as const, links: {} as Record<string, string> };
    if (!pf.ok) back(`error=${encodeURIComponent(pf.error)}`);
    const { error: e2 } = await sb.from("creator_profiles").update({ social_links: (links as any).links, portfolio_url: Object.values((pf as any).links)[0] ?? null }).eq("user_id", user.id);
    if (e2) back(`error=${encodeURIComponent("Could not save your creator links.")}`);
  }
  revalidatePath("/settings/profile");
  const uname = (row.username as string | undefined) ?? cur?.username;
  if (uname) revalidatePath(`/u/${uname}`);
  back("saved=1");
}

export default async function Page(props: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await props.searchParams;
  const { sb, user } = await requireUser();
  const { data: mine } = await sb.rpc("my_profile_settings");   // owner-only read (0040): these columns are not directly readable
  const p = mine as MyProfile | null;
  if (!p) redirect("/login");
  const { data: cp } = await sb.from("creator_profiles").select("portfolio_url,social_links,verified_at").eq("user_id", user.id).maybeSingle();
  const links = (cp?.social_links ?? {}) as Record<string, string>;
  const Check = ({ name, on, label, hint }: { name: string; on: boolean; label: string; hint: string }) => (
    <label className="flex items-start gap-3"><input type="checkbox" name={name} defaultChecked={on} className="mt-1" /><span><span className="font-medium">{label}</span><span className="block text-sm text-mute">{hint}</span></span></label>);
  return (
    <>
      <p className="mt-4 text-sm"><Link className="text-blue underline" href={`/u/${p.username}`}>← View profile</Link> · <Link className="text-blue underline" href="/settings">All settings</Link></p>
      <h1 className="mt-2 text-2xl font-bold">Edit profile</h1>
      {sp.saved && <p role="status" className="neu-in mt-3 p-3 text-green-600">Profile saved.</p>}
      {sp.error && <p role="alert" className="neu-in mt-3 p-3 text-red-500">{sp.error}</p>}
      <section className="mt-4" aria-label="Images"><ProfileImages avatar={profileImageUrl(p.avatar_url)} banner={profileImageUrl(p.banner_url)} /></section>
      <form action={save} className="neu mt-5 space-y-5 p-5">
        <UsernameField current={p.username} />
        <label className="block"><span className="font-semibold">Display name</span><input name="display_name" defaultValue={p.display_name} maxLength={DISPLAY_NAME_MAX} required className="neu-in mt-1 w-full px-3 py-2" /></label>
        <label className="block"><span className="font-semibold">Headline</span><input name="headline" defaultValue={p.headline ?? ""} maxLength={80} placeholder="Indie creator · Reader" className="neu-in mt-1 w-full px-3 py-2" /></label>
        <label className="block"><span className="font-semibold">Biography</span><textarea name="biography" defaultValue={p.biography ?? ""} maxLength={BIOGRAPHY_MAX} rows={4} className="neu-in mt-1 w-full px-3 py-2" /></label>
        <label className="block"><span className="font-semibold">Location</span><input name="location" defaultValue={p.location ?? ""} maxLength={60} className="neu-in mt-1 w-full px-3 py-2" /></label>
        {cp && <fieldset className="space-y-3"><legend className="font-semibold">Creator links</legend>
          <p className="text-sm text-mute">https:// links only. Verification is granted by M2M staff and cannot be edited here{cp.verified_at ? " (your account is verified)" : ""}.</p>
          <label className="block text-sm">Portfolio<input name="portfolio_url" defaultValue={cp.portfolio_url ?? ""} className="neu-in mt-1 w-full px-3 py-2" /></label>
          {["Website", "YouTube", "GitHub", "X", "Instagram"].map((k) => <label key={k} className="block text-sm">{k}<input name={`link_${k}`} defaultValue={links[k] ?? ""} className="neu-in mt-1 w-full px-3 py-2" /></label>)}
        </fieldset>}
        <fieldset className="space-y-3"><legend className="font-semibold">Privacy</legend>
          <label className="block text-sm">Who can view your profile
            <select name="profile_visibility" defaultValue={p.profile_visibility} className="neu-in mt-1 w-full px-3 py-2">
              <option value="public">Everyone</option><option value="members">Signed-in members only</option><option value="private">Only me</option></select></label>
          <Check name="show_reading_activity" on={p.show_reading_activity} label="Show my reading activity" hint="Off by default. Reading history is never public unless you turn this on." />
          <Check name="show_reading_lists" on={p.show_reading_lists} label="Show my reading lists" hint="Plan to read, reading, completed and so on." />
          <Check name="show_favourites" on={p.show_favourites} label="Show my favourite comics" hint="" />
          <Check name="show_following" on={p.show_following} label="Show who I follow" hint="Your follower count is always visible when your profile is." />
        </fieldset>
        <button className="btn font-semibold" type="submit">Save profile</button>
      </form>
    </>
  );
}
