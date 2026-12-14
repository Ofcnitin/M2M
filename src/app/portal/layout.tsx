import type { Metadata } from "next";
export const metadata: Metadata = { title: { default: "M2M Admin", template: "%s · M2M Admin" }, robots: { index: false, follow: false, nocache: true } };
export default function PortalLayout({ children }: { children: React.ReactNode }) { return <>{children}</>; }
