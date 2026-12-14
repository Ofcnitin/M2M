import { LoginForm } from "@/components/portal/LoginForm";
export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";
const NOTICES: Record<string, string> = { expired: "Your session ended. Please sign in again.", denied: "Please sign in again." };
export default async function Page(props: { searchParams: Promise<{ error?: string }> }) {
  const sp = await props.searchParams;
  return (
    <div className="mx-auto max-w-sm px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">M2M <span className="text-accent">Admin</span></h1>
      <LoginForm notice={sp.error ? NOTICES[sp.error] : undefined} />
    </div>
  );
}
