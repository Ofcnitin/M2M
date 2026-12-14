import { AuthForm } from "@/components/AuthForm";
import { safeNext } from "@/lib/url";
export const metadata = { title: "Sign in" };
export default async function Login(props: { searchParams: Promise<{ next?: string }> }) {
  const searchParams = await props.searchParams;
  const next = safeNext(searchParams.next);
  return <AuthForm next={next} />;
}
