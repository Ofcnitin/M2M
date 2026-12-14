import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/url";
import { POLICY_DOCS, isPolicyKind, type PendingPolicy } from "@/lib/legal";
import { AuraCheckboxField } from "@/components/AuraControls";

export const metadata = { title: "Welcome to M2M" };
export const dynamic = "force-dynamic";

async function pending(): Promise<{ sb: ReturnType<typeof supabaseServer>; items: PendingPolicy[] }> {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/welcome");
  const { data } = await sb.rpc("my_pending_policies");
  const items = ((data ?? []) as { kind: string; version: string }[]).filter((r) => isPolicyKind(r.kind)) as PendingPolicy[];
  return { sb, items };
}

async function accept(fd: FormData) {
  "use server";
  const next = safeNext(String(fd.get("next") ?? ""), "/");
  const { sb, items } = await pending();
  // The versions come from the database, never from the form: the form can only say "yes" for each kind.
  const missing = items.filter((i) => fd.get(`accept_${i.kind}`) !== "on");
  if (missing.length) redirect(`/welcome?error=${encodeURIComponent("Please tick every box to continue.")}&next=${encodeURIComponent(next)}`);
  if (items.length) {
    const { error } = await sb.rpc("accept_policies", { p_items: items });
    if (error) redirect(`/welcome?error=${encodeURIComponent("We couldn't record your acceptance. Please try again.")}&next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

async function decline() {
  "use server";
  const sb = supabaseServer();
  await sb.auth.signOut();
  redirect("/?declined=1");
}

export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const { items } = await pending();
  const target = safeNext(next, "/");
  if (items.length === 0) redirect(target);
  return (
    <section className="neu mx-auto mt-6 max-w-xl p-8">
      <h1 className="text-2xl font-bold tracking-tight">Welcome to M2M</h1>
      <p className="mt-3 text-sm text-mute">Before you continue, please read and accept the documents below. You need to accept them to use M2M. If you decline, you will be signed out and can still read these documents.</p>
      {error && <p role="alert" className="neu-in mt-4 p-3 text-sm">{error}</p>}
      <form action={accept} className="mt-5 grid gap-4">
        <input type="hidden" name="next" value={target} />
        {items.map((i) => {
          const doc = POLICY_DOCS[i.kind];
          return (
            <AuraCheckboxField key={i.kind} name={`accept_${i.kind}`} required label={`Accept the ${doc.title}`}>
              I have read and accept the <Link href={doc.href} target="_blank" className="underline">{doc.title}</Link> <span className="text-xs text-mute">(version {i.version})</span>. {doc.summary}
            </AuraCheckboxField>
          );
        })}
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary px-5 py-2 text-sm">Accept and continue</button>
          <button formAction={decline} formNoValidate className="btn">Decline</button>
        </div>
      </form>
      <p className="mt-5 text-xs text-mute">Age verification is a separate step and is not part of this acceptance.</p>
    </section>
  );
}
