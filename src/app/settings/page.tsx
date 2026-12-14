import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { CONTENT_WARNINGS, sanitizeContentWarnings } from "@/lib/age-core";
import { parseProfileInput, BIOGRAPHY_MAX, DISPLAY_NAME_MAX } from "@/lib/profile-input";
import { AuraToggleField } from "@/components/AuraControls";
import { AccessibilitySettings, AppearanceSettings, ReadingSettings } from "@/components/SettingsClient";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const PREFS = [["new_chapter", "New chapters from creators and series I follow"], ["comment_reply", "Replies to my comments"], ["series_comment", "Comments on my series"], ["new_follower", "New followers"]] as const;

async function requireUser() {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/settings");
  return { sb, user };
}
const done = (section: string) => redirect(`/settings?saved=${section}#${section}`);

async function saveProfile(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const parsed = parseProfileInput(fd.get("display_name"), fd.get("biography"));
  if (!parsed.ok) redirect(`/settings?error=${encodeURIComponent(parsed.error)}#profile`);
  // RLS (profiles_update_own) limits this to the caller's own row; profiles_guard pins role/suspension/age columns.
  const { error } = await sb.from("profiles").update({ display_name: parsed.display_name, biography: parsed.biography }).eq("id", user.id);
  if (error) redirect(`/settings?error=${encodeURIComponent("Could not save your profile. Please try again.")}#profile`);
  revalidatePath("/settings");
  done("profile");
}

async function savePrefs(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const { error } = await sb.from("notification_preferences").upsert(PREFS.map(([type]) => ({ user_id: user.id, type, enabled: fd.get(type) === "on" })));
  if (error) redirect(`/settings?error=${encodeURIComponent("Could not save notification settings.")}#notifications`);
  revalidatePath("/settings");
  done("notifications");
}

// Content preferences live on the user's own profiles row (0024). They only affect discovery and search;
// showing mature series still requires age verification (SEC-007), which this action cannot change.
async function saveContentPrefs(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const { error } = await sb.from("profiles").update({
    show_mature_content: fd.get("show_mature_content") === "on",
    excluded_warnings: sanitizeContentWarnings(fd.getAll("excluded_warning").map(String)),
  }).eq("id", user.id);
  if (error) redirect(`/settings?error=${encodeURIComponent("Could not save content preferences.")}#content`);
  revalidatePath("/settings");
  done("content");
}

async function signOutOthers() {
  "use server";
  const { sb } = await requireUser();
  const { error } = await sb.auth.signOut({ scope: "others" });
  if (error) redirect(`/settings?error=${encodeURIComponent("Could not sign out other sessions.")}#privacy`);
  done("privacy");
}

const SECTIONS = [["profile", "Account & profile"], ["appearance", "Appearance"], ["reading", "Reading"], ["notifications", "Notifications"], ["content", "Content"], ["privacy", "Privacy & security"], ["accessibility", "Accessibility"]] as const;

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams;
  const { sb, user } = await requireUser();
  const { data: profile } = await sb.from("profiles").select("username,display_name,created_at,excluded_warnings").eq("id", user.id).maybeSingle();
  const { data: mine } = await sb.rpc("my_profile_settings");   // owner-only fields, including show_mature_content (0046)
  const ownerSettings = mine as { biography?: string | null; show_mature_content?: boolean | null } | null;
  const p = { ...(profile as object), biography: ownerSettings?.biography ?? null, show_mature_content: ownerSettings?.show_mature_content ?? false } as unknown as { username?: string; display_name?: string; biography?: string | null; created_at?: string; show_mature_content?: boolean | null; excluded_warnings?: string[] | null } | null;
  const { data: prefRows } = await sb.from("notification_preferences").select("type,enabled");
  const off = new Set((prefRows ?? []).filter((r) => !r.enabled).map((r) => r.type));
  const excluded = new Set<string>(p?.excluded_warnings ?? []);
  const card = "neu-sm grid gap-3 p-5 text-sm scroll-mt-24";
  const ok = (s: string) => saved === s ? <p role="status" className="text-sm text-accent">Saved.</p> : null;

  return (
    <>
      <h1 className="mb-2 mt-4 text-3xl font-bold tracking-tight">Settings</h1>
      <p className="mb-6 text-sm text-mute">Appearance, reading and accessibility choices are saved in this browser and, when you are signed in, synced to your other devices. Interface sound stays on each device. Everything else is saved to your account.</p>
      {error && <p role="alert" className="neu-in mb-4 p-4 text-sm">{error}</p>}
      <nav aria-label="Settings sections" className="mb-6 flex flex-wrap gap-2">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="btn">{label}</a>)}
      </nav>
      <div className="grid gap-6">
        <section id="profile" aria-labelledby="h-profile" className={card}>
          <h2 id="h-profile" className="font-semibold">Account &amp; profile</h2>
          <p className="flex flex-wrap gap-3 text-sm"><Link href="/settings/profile" className="btn">Edit profile, photo, banner &amp; privacy</Link>{p?.username && <Link href={`/u/${p.username}`} className="btn">View public profile</Link>}</p>
          <dl className="grid gap-1 text-mute">
            <div className="flex gap-2"><dt>Email</dt><dd className="text-ink">{user.email}</dd></div>
            <div className="flex gap-2"><dt>Username</dt><dd className="text-ink">{p?.username ?? "—"}</dd></div>
            {p?.created_at && <div className="flex gap-2"><dt>Joined</dt><dd className="text-ink">{new Date(p.created_at).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}</dd></div>}
          </dl>
          <form action={saveProfile} className="grid gap-3">
            <label className="grid gap-1"><span className="text-mute">Display name</span>
              <input name="display_name" required maxLength={DISPLAY_NAME_MAX} defaultValue={p?.display_name ?? ""} className="neu-in px-4 py-3" /></label>
            <label className="grid gap-1"><span className="text-mute">Biography</span>
              <textarea name="biography" rows={4} maxLength={BIOGRAPHY_MAX} defaultValue={p?.biography ?? ""} className="neu-in px-4 py-3" /></label>
            <div className="flex items-center gap-3"><button className="btn w-fit">Save profile</button>{ok("profile")}</div>
          </form>
        </section>

        <section id="appearance" aria-labelledby="h-appearance" className={card}>
          <h2 id="h-appearance" className="font-semibold">Appearance <span className="text-xs font-normal text-mute">(synced when signed in)</span></h2>
          <AppearanceSettings />
        </section>

        <section id="reading" aria-labelledby="h-reading" className={card}>
          <h2 id="h-reading" className="font-semibold">Reading <span className="text-xs font-normal text-mute">(synced when signed in)</span></h2>
          <ReadingSettings />
        </section>

        <section id="notifications" aria-labelledby="h-notifications" className={card}>
          <h2 id="h-notifications" className="font-semibold">Notifications</h2>
          <form action={savePrefs} className="grid gap-3">
            {PREFS.map(([type, label]) => <AuraToggleField key={type} name={type} defaultChecked={!off.has(type)} label={label}>{label}</AuraToggleField>)}
            <div className="flex items-center gap-3"><button className="btn w-fit">Save notification settings</button>{ok("notifications")}</div>
          </form>
          <p className="text-xs text-mute">Your notification list is on the <Link href="/notifications" className="underline">Notifications page</Link>. Notifications are kept for 90 days.</p>
        </section>

        <section id="content" aria-labelledby="h-content" className={card}>
          <h2 id="h-content" className="font-semibold">Content preferences</h2>
          <form action={saveContentPrefs} className="grid gap-3">
            <AuraToggleField name="show_mature_content" defaultChecked={p?.show_mature_content === true} label="Show Mature 18+ series in discovery and search">Show Mature 18+ series in discovery and search</AuraToggleField>
            <fieldset>
              <legend className="mb-2 text-mute">Hide series with these themes from my discovery</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {CONTENT_WARNINGS.map((w) => (
                  <label key={w.value} className="flex items-center gap-2"><input type="checkbox" name="excluded_warning" value={w.value} defaultChecked={excluded.has(w.value)} />{w.label}</label>
                ))}
              </div>
            </fieldset>
            <p className="text-xs text-mute">These preferences only affect discovery and search listings. They do not change what you can open directly, and showing mature series still requires <Link href="/age" className="underline">age verification</Link>.</p>
            <div className="flex items-center gap-3"><button className="btn w-fit">Save content preferences</button>{ok("content")}</div>
          </form>
        </section>

        <section id="privacy" aria-labelledby="h-privacy" className={card}>
          <h2 id="h-privacy" className="font-semibold">Privacy &amp; security</h2>
          <form action={signOutOthers} className="flex flex-wrap items-center gap-3">
            <button className="btn w-fit">Sign out other devices</button>{ok("privacy")}
            <span className="text-xs text-mute">Ends every session except this one.</span>
          </form>
          <p className="flex flex-wrap gap-3 text-sm"><Link href="/settings/security" className="btn">Password, sessions &amp; delete account</Link><Link href="/settings/profile#privacy" className="btn">Profile privacy</Link></p>
          <p className="text-xs text-mute">Read the <Link href="/privacy" className="underline">Privacy Policy</Link> and <Link href="/terms" className="underline">Terms</Link>.</p>
        </section>

        <section id="accessibility" aria-labelledby="h-accessibility" className={card}>
          <h2 id="h-accessibility" className="font-semibold">Accessibility <span className="text-xs font-normal text-mute">(synced when signed in)</span></h2>
          <AccessibilitySettings />
        </section>
      </div>
    </>
  );
}
