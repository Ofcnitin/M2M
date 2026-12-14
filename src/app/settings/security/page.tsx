import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimitFromEnv, rateLimitShared } from "@/lib/rate-limit";
import { verifyPassword } from "@/lib/reauth";
import { validateNewPassword } from "@/lib/password";
import { GRACE_DAYS, daysLeft, deletionConfirmed } from "@/lib/account-deletion";
import { describeUserAgent, maskIp } from "@/lib/sessions";

export const metadata = { title: "Security & account" };
export const dynamic = "force-dynamic";

async function requireUser() {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/settings/security");
  return { sb, user: user! };
}
const back = (q: string, hash = "") => redirect(`/settings/security?${q}${hash}`);
const fail = (msg: string, hash: string) => back(`error=${encodeURIComponent(msg)}`, hash);

async function reauth(sb: ReturnType<typeof supabaseServer>, email: string | undefined, password: string, hash: string) {
  const rl = await rateLimitShared(sb, "reauth", rateLimitFromEnv("REAUTH", { limit: 5, windowMs: 15 * 60_000 }));   // password guessing is capped per account
  if (!rl.ok) fail("Too many attempts. Please wait a few minutes.", hash);
  if (!(await verifyPassword(email, password))) fail("Your current password is not correct.", hash);
}

/** Ends every other session. Returns false when it failed, so the page never claims other devices were signed out when they were not. */
async function endOtherSessions(sb: ReturnType<typeof supabaseServer>): Promise<boolean> {
  try { const { error } = await sb.auth.signOut({ scope: "others" }); return !error; } catch { return false; }
}

async function changePassword(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const current = String(fd.get("current") ?? ""), next = String(fd.get("next") ?? "");
  if (next !== String(fd.get("confirm") ?? "")) fail("The new passwords do not match.", "#password");
  const { data: p } = await sb.from("profiles").select("username").eq("id", user.id).maybeSingle();
  const v = validateNewPassword({ password: next, current, email: user.email, username: p?.username });
  if (!v.ok) fail(v.error, "#password");
  await reauth(sb, user.email, current, "#password");
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) fail("Could not change your password. Please try again.", "#password");
  back((await endOtherSessions(sb)) ? "saved=password" : "saved=password-partial", "#password");   // a password change ends every other session
}

async function revokeSession(fd: FormData) {
  "use server";
  const { sb } = await requireUser();
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) fail("Invalid session.", "#sessions");
  const { error } = await sb.rpc("revoke_my_session", { p_id: id });
  if (error) fail("Could not sign out that device.", "#sessions");
  revalidatePath("/settings/security"); back("saved=sessions", "#sessions");
}

async function signOutOthers() {
  "use server";
  const { sb } = await requireUser();
  const { error } = await sb.auth.signOut({ scope: "others" });
  if (error) fail("Could not sign out other devices.", "#sessions");
  back("saved=sessions", "#sessions");
}

async function requestDeletion(fd: FormData) {
  "use server";
  const { sb, user } = await requireUser();
  const { data: p } = await sb.from("profiles").select("username").eq("id", user.id).maybeSingle();
  const c = deletionConfirmed({ typed: fd.get("typed"), username: p?.username, acknowledged: fd.get("ack") });
  if (!c.ok) fail(c.error, "#delete");
  await reauth(sb, user.email, String(fd.get("password") ?? ""), "#delete");
  const { error } = await sb.rpc("request_account_deletion");
  if (error) fail(error.code === "42501" ? "Staff accounts cannot be deleted here." : "Could not schedule deletion. Please try again.", "#delete");
  back((await endOtherSessions(sb)) ? "saved=delete" : "saved=delete-partial", "#delete");
}

async function cancelDeletion() {
  "use server";
  const { sb } = await requireUser();
  const { error } = await sb.rpc("cancel_account_deletion");
  if (error) fail("Could not cancel. Please try again.", "#delete");
  back("saved=cancelled", "#delete");
}

export default async function Page(props: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await props.searchParams;
  const { sb, user } = await requireUser();
  const [{ data: sess }, { data: del }, { data: prof }] = await Promise.all([
    sb.rpc("list_my_sessions"), sb.from("account_deletion_requests").select("scheduled_for").maybeSingle(),
    sb.from("profiles").select("username,role").eq("id", user.id).maybeSingle(),
  ]);
  const sessions = (sess ?? []) as { id: string; created_at: string; last_active: string; user_agent: string | null; ip: string | null; is_current: boolean }[];
  const card = "neu-sm grid gap-3 p-5 text-sm scroll-mt-24";
  const ok = (s: string, text = "Saved.") => (sp.saved === s ? <p role="status" className="text-sm text-accent">{text}</p> : null);
  const partial = (s: string, text: string) => (sp.saved === s ? <p role="alert" className="text-sm text-red-500">{text}</p> : null);
  const pastDue = !!del && Date.parse(del.scheduled_for) <= Date.now();
  return (
    <>
      <p className="mt-4 text-sm"><Link className="text-blue underline" href="/settings">← Settings</Link></p>
      <h1 className="mb-6 mt-2 text-3xl font-bold tracking-tight">Security &amp; account</h1>
      {sp.error && <p role="alert" className="neu-in mb-4 p-4 text-sm text-red-500">{sp.error}</p>}
      <div className="grid gap-6">
        <section id="password" aria-labelledby="h-pw" className={card}>
          <h2 id="h-pw" className="font-semibold">Change password</h2>
          <form action={changePassword} className="grid gap-3" autoComplete="off">
            <label className="grid gap-1"><span className="text-mute">Current password</span><input name="current" type="password" required autoComplete="current-password" className="neu-in px-4 py-3" /></label>
            <label className="grid gap-1"><span className="text-mute">New password (8 to 72 characters)</span><input name="next" type="password" required minLength={8} autoComplete="new-password" className="neu-in px-4 py-3" /></label>
            <label className="grid gap-1"><span className="text-mute">Repeat new password</span><input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="neu-in px-4 py-3" /></label>
            <div className="flex flex-wrap items-center gap-3"><button className="btn w-fit">Change password</button>{ok("password", "Password changed. Other devices were signed out.")}{partial("password-partial", "Password changed, but other devices could not be signed out. Use \u201cSign out all other devices\u201d below.")}</div>
          </form>
          <p className="text-xs text-mute">You will stay signed in here; every other device is signed out. Forgot your password? There is no self-service reset yet: open a ticket under &ldquo;Account and login&rdquo; from the Help Center.</p>
        </section>

        <section id="sessions" aria-labelledby="h-ses" className={card}>
          <h2 id="h-ses" className="font-semibold">Where you are signed in</h2>
          {sessions.length === 0 ? <p className="text-mute">Session details are not available right now.</p> : (
            <ul className="grid gap-2">{sessions.map((s) => (
              <li key={s.id} className="neu-in flex flex-wrap items-center gap-3 p-3">
                <span className="min-w-0 flex-1"><b>{describeUserAgent(s.user_agent)}</b>{s.is_current && <span className="ml-2 rounded-full bg-blue2 px-2 py-0.5 text-xs">This device</span>}
                  <span className="block text-xs text-mute">Last active {new Date(s.last_active).toLocaleString()}{maskIp(s.ip) ? ` · ${maskIp(s.ip)}` : ""}</span></span>
                {!s.is_current && <form action={revokeSession}><input type="hidden" name="id" value={s.id} /><button className="btn">Sign out</button></form>}
              </li>))}</ul>)}
          <form action={signOutOthers} className="flex flex-wrap items-center gap-3"><button className="btn w-fit">Sign out all other devices</button>{ok("sessions", "Done.")}</form>
          <p className="text-xs text-mute">A signed-out device can no longer renew its session; one that was open may keep working for up to an hour until its current access expires.</p>
        </section>

        <section id="delete" aria-labelledby="h-del" className={card}>
          <h2 id="h-del" className="font-semibold">Delete account</h2>
          {del ? (
            <>
              {pastDue
                ? <p role="status">The waiting period has ended and your account will be erased shortly. You can still cancel until the erasure starts. Your profile is already hidden from other people.</p>
                : <p role="status">Your account is scheduled for deletion on <b>{new Date(del.scheduled_for).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}</b> ({daysLeft(del.scheduled_for)} days left). Your profile is already hidden from other people.</p>}
              <form action={cancelDeletion} className="flex flex-wrap items-center gap-3"><button className="btn w-fit font-semibold">Cancel deletion and keep my account</button>{ok("cancelled", "Deletion cancelled.")}</form>
            </>
          ) : prof?.role === "admin" || prof?.role === "moderator" ? <p className="text-mute">Staff accounts are removed by a super admin.</p> : (
            <form action={requestDeletion} className="grid gap-3" autoComplete="off">
              <p>Deleting your account permanently removes your profile, library, follows, comments, ratings, support tickets and, <b>if you are a creator, your series, chapters and images</b>. Your profile is hidden immediately; after {GRACE_DAYS} days everything is erased and this cannot be undone. You can cancel any time before then by signing in.</p>
              <label className="grid gap-1"><span className="text-mute">Type your username (<b>{prof?.username}</b>) to confirm</span><input name="typed" required className="neu-in px-4 py-3" autoCapitalize="none" /></label>
              <label className="grid gap-1"><span className="text-mute">Current password</span><input name="password" type="password" required autoComplete="current-password" className="neu-in px-4 py-3" /></label>
              <label className="flex items-start gap-3"><input type="checkbox" name="ack" required className="mt-1" /><span>I understand my content will be permanently deleted after {GRACE_DAYS} days.</span></label>
              <div className="flex flex-wrap items-center gap-3"><button className="btn w-fit">Schedule account deletion</button>{ok("delete", "Deletion scheduled.")}{partial("delete-partial", "Deletion scheduled, but other devices could not be signed out. Use the Sessions section above.")}</div>
            </form>)}
        </section>
      </div>
    </>
  );
}
