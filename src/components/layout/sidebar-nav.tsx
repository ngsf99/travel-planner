"use client";

import { Map, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const ITEMS = [
  {
    href: "/trips",
    label: "Trips",
    icon: Map,
    isActive: (path: string) => path === "/trips" || (path.startsWith("/trips/") && path !== "/trips/new"),
  },
  { href: "/trips/new", label: "New trip", icon: Plus, isActive: (path: string) => path === "/trips/new" },
  { href: "/profile", label: "Profile", icon: UserRound, isActive: (path: string) => path.startsWith("/profile") },
];

type Props = { onNavigate?: () => void };

/**
 * The pathname is request data on dynamic routes, so with Cache Components it must sit
 * behind <Suspense>: the static shell shows the links without an active state.
 */
export function SidebarNav({ onNavigate }: Props) {
  return (
    <Suspense fallback={<NavLinks activePath={null} onNavigate={onNavigate} />}>
      <CurrentNav onNavigate={onNavigate} />
    </Suspense>
  );
}

function CurrentNav({ onNavigate }: Props) {
  const pathname = usePathname();
  return <NavLinks activePath={pathname} onNavigate={onNavigate} />;
}

function NavLinks({ activePath, onNavigate }: Props & { activePath: string | null }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {ITEMS.map(({ href, label, icon: Icon, isActive }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          aria-current={activePath && isActive(activePath) ? "page" : undefined}
          className="nav-item"
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
