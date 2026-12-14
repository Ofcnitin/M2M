import { requirePortalStep } from "@/lib/portal/auth";
import { VerifyForm } from "@/components/portal/MfaForms";
export const metadata = { title: "Two-factor check" };
export const dynamic = "force-dynamic";
export default async function Page() { await requirePortalStep("verify"); return <div className="mx-auto max-w-sm px-5 py-16"><h1 className="mb-6 text-2xl font-bold">Two-factor check</h1><VerifyForm /></div>; }
