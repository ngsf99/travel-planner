"use client";

import {
  CalendarCheck,
  FileText,
  LayoutGrid,
  ListChecks,
  Map,
  MapPin,
  Plus,
  Sparkles,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import type { TripLink } from "@/lib/trips/queries";

/** Sections of an open trip. Each is an element id in the trip workspace. */
const TRIP_SECTIONS: { hash: string; label: string; icon: LucideIcon }[] = [
  { hash: "itinerary", label: "Itinerary", icon: ListChecks },
  { hash: "trip-map", label: "Map", icon: Map },
  { hash: "trip-costs", label: "Budget", icon: Wallet },
  { hash: "book-ahead", label: "Book ahead", icon: CalendarCheck },
  { hash: "trip-chat", label: "Assistant", icon: Sparkles },
];

/** How many trips the rail lists before pointing at the trips page. */
const MAX_TRIPS = 6;

const STATUS_NOTE: Partial<Record<TripLink["status"], string>> = {
  draft: "Draft",
  generating: "Planning",
  failed: "Failed",
};

type Props = { trips: TripLink[] };

/**
 * The side rail's navigation, console style: a primary action, then small labelled groups.
 * The pathname is request data on dynamic routes, so with Cache Components it must sit
 * behind <Suspense>: the static shell shows the links without an active state.
 */
export function SidebarNav({ trips }: Props) {
  return (
    <Suspense fallback={<NavLinks path={null} trips={trips} />}>
      <CurrentNav trips={trips} />
    </Suspense>
  );
}

function CurrentNav({ trips }: Props) {
  return <NavLinks path={usePathname()} trips={trips} />;
}

function NavLinks({ path, trips }: Props & { path: string | null }) {
  const openId = path?.match(/^\/trips\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null;
  const open = trips.find((trip) => trip.id === openId);
  // Always show the open trip, even when it's further down than the rail lists.
  const listed = trips.slice(0, MAX_TRIPS);
  if (open && !listed.includes(open)) listed[listed.length - 1] = open;

  return (
    <nav aria-label="Main" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link href="/trips/new" className="btn btn-dark mb-2 justify-start gap-2 px-3">
          <Plus className="size-4" strokeWidth={2.5} aria-hidden />
          New trip
        </Link>
        <NavRow href="/trips" icon={LayoutGrid} current={path === "/trips"}>
          All trips
        </NavRow>
      </div>

      {open?.status === "ready" && (
        <Group label="This trip">
          {TRIP_SECTIONS.map(({ hash, label, icon }) => (
            <NavRow key={hash} href={`/trips/${open.id}#${hash}`} icon={icon}>
              {label}
            </NavRow>
          ))}
          <NavRow
            href={`/trips/${open.id}/budget`}
            icon={FileText}
            current={path === `/trips/${open.id}/budget`}
          >
            Budget report
          </NavRow>
        </Group>
      )}

      {listed.length > 0 && (
        <Group label="Your trips">
          {listed.map((trip) => (
            <NavRow
              key={trip.id}
              href={`/trips/${trip.id}`}
              icon={MapPin}
              current={trip.id === openId && path === `/trips/${trip.id}`}
              note={STATUS_NOTE[trip.status]}
            >
              {trip.title || trip.destination}
            </NavRow>
          ))}
          {trips.length > listed.length && (
            <Link href="/trips" className="nav-item text-fg-subtle">
              <span className="size-4" aria-hidden />
              {trips.length - listed.length} more
            </Link>
          )}
        </Group>
      )}

      <Group label="Account">
        <NavRow href="/profile" icon={UserRound} current={path?.startsWith("/profile") ?? false}>
          Profile
        </NavRow>
      </Group>
    </nav>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="nav-label">{label}</p>
      {children}
    </div>
  );
}

function NavRow({
  href,
  icon: Icon,
  current = false,
  note,
  children,
}: {
  href: string;
  icon: LucideIcon;
  current?: boolean;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className="nav-item">
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {note && <span className="shrink-0 text-xs font-medium opacity-70">{note}</span>}
    </Link>
  );
}
