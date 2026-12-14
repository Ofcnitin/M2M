"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Home and Discover: two equal buttons. Same links and classes as before; aria-current marks the page you are on. */
export function PrimaryNav() {
  const path = usePathname();
  return (
    <nav className="m2m-primary-nav" aria-label="Main">
      {[["/", "Home"], ["/discover", "Discover"]].map(([h, l]) => (
        <Link key={h} href={h} className="btn" aria-current={(h === "/" ? path === "/" : path === h || path.startsWith(h + "/")) ? "page" : undefined}>{l}</Link>
      ))}
    </nav>
  );
}
