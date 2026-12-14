import { requirePortalStep } from "@/lib/portal/auth";
import { PolicyForm } from "@/components/portal/MfaForms";
import { ADMIN_POLICY_POINTS } from "@/lib/portal/perms";
export const metadata = { title: "Staff access policy" };
export const dynamic = "force-dynamic";
export default async function Page() { await requirePortalStep("policy"); return <div className="mx-auto max-w-lg px-5 py-16"><h1 className="mb-6 text-2xl font-bold">Staff access policy</h1><PolicyForm points={ADMIN_POLICY_POINTS} /></div>; }
