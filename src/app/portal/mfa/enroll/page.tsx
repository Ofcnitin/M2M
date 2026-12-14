import { requirePortalStep } from "@/lib/portal/auth";
import { EnrollForm } from "@/components/portal/MfaForms";
export const metadata = { title: "Set up two-factor" };
export const dynamic = "force-dynamic";
export default async function Page() { await requirePortalStep("enroll"); return <div className="mx-auto max-w-sm px-5 py-16"><h1 className="mb-6 text-2xl font-bold">Set up two-factor</h1><EnrollForm /></div>; }
