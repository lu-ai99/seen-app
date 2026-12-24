"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, Clock, House, Stethoscope, User } from "lucide-react";

const TABS = [
  { href: "/app", label: "Home", icon: House },
  { href: "/app/history", label: "History", icon: Clock },
  { href: "/app/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/app/doctors", label: "Doctors", icon: Stethoscope },
  { href: "/app/me", label: "Me", icon: User },
];

/** Shown on the five main screens only, as in the confirmed design. */
export function BottomNav() {
  const path = usePathname();
  if (!TABS.some((t) => t.href === path)) return null;
  return (
    <nav className="bottomnav no-print" aria-label="Main">
      <div>
        {TABS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} transitionTypes={["tab"]} aria-current={href === path ? "page" : undefined}><Icon aria-hidden />{label}</Link>
        ))}
      </div>
    </nav>
  );
}
