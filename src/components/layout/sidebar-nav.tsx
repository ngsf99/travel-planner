"use client";

import { LayoutGrid, MapPin, Plus, Search, UserRound, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { useT } from "@/i18n/client";
import { stripLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { Link } from "@/i18n/link";
import { QUICK_SWITCH_EVENT } from "@/lib/rail";
import type { TripLink } from "@/lib/trips/queries";

/** How many trips the rail lists before pointing at the trips page. */
const MAX_TRIPS = 6;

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
  // Compare app paths: "/ja/trips" is "/trips" on a Japanese page.
  return <NavLinks path={stripLocale(usePathname()).path} trips={trips} />;
}

function NavLinks({ path, trips }: Props & { path: string | null }) {
  const { t } = useT();
  const status = t.shell.tripStatus as Partial<Record<TripLink["status"], string>>;
  const openId = path?.match(/^\/trips\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null;
  const open = trips.find((trip) => trip.id === openId);
  // Always show the open trip, even when it's further down than the rail lists.
  const listed = trips.slice(0, MAX_TRIPS);
  if (open && !listed.includes(open)) listed[listed.length - 1] = open;

  return (
    <nav aria-label={t.shell.mainNav} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link
          href="/trips/new"
          title={t.common.newTrip}
          className="btn btn-dark mb-2 justify-start gap-2 px-3 rail-mini:justify-center rail-mini:px-0"
        >
          <Plus className="size-4 shrink-0" strokeWidth={2.5} aria-hidden />
          <span className="rail-mini:sr-only">{t.common.newTrip}</span>
        </Link>
        <button
          type="button"
          data-closes-menu
          title={t.common.searchTrips}
          className="nav-item w-full text-left rail-mini:justify-center rail-mini:px-0"
          onClick={() => window.dispatchEvent(new Event(QUICK_SWITCH_EVENT))}
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate rail-mini:sr-only">{t.common.searchTrips}</span>
          <kbd className="shrink-0 rounded-sm bg-surface-muted px-1.5 font-sans text-xs font-medium text-fg-subtle max-lg:hidden rail-mini:hidden">
            ⌘K
          </kbd>
        </button>
        <NavRow href="/trips" icon={LayoutGrid} current={path === "/trips"}>
          {t.common.allTrips}
        </NavRow>
      </div>

      {listed.length > 0 && (
        <Group label={t.shell.yourTrips}>
          {listed.map((trip) => (
            <NavRow
              key={trip.id}
              href={`/trips/${trip.id}`}
              icon={MapPin}
              monogram={monogram(trip.title || trip.destination)}
              current={trip.id === openId}
              note={status[trip.status]}
            >
              {trip.title || trip.destination}
            </NavRow>
          ))}
          {trips.length > listed.length && (
            <Link href="/trips" className="nav-item text-fg-subtle rail-mini:hidden">
              <span className="size-4" aria-hidden />
              {fmt(t.shell.more, { count: trips.length - listed.length })}
            </Link>
          )}
        </Group>
      )}

      <Group label={t.shell.account}>
        <NavRow href="/profile" icon={UserRound} current={path?.startsWith("/profile") ?? false}>
          {t.common.profile}
        </NavRow>
      </Group>
    </nav>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="nav-label rail-mini:sr-only">{label}</p>
      {children}
    </div>
  );
}

/** Two letters to tell trips apart when the rail shows icons only. */
function monogram(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

function NavRow({
  href,
  icon: Icon,
  monogram,
  current = false,
  note,
  children,
}: {
  href: string;
  icon: LucideIcon;
  /** Shown instead of the icon while the rail is collapsed. */
  monogram?: string;
  current?: boolean;
  note?: string;
  children: string;
}) {
  return (
    <Link
      href={href}
      title={note ? `${children} · ${note}` : children}
      aria-current={current ? "page" : undefined}
      className="nav-item rail-mini:justify-center rail-mini:px-0"
    >
      <Icon className={`size-4 shrink-0 ${monogram ? "rail-mini:hidden" : ""}`} aria-hidden />
      {monogram && (
        <span className="hidden text-xs font-bold tracking-wide rail-mini:block" aria-hidden>
          {monogram}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate rail-mini:sr-only">{children}</span>
      {note && <span className="shrink-0 text-xs font-medium opacity-70 rail-mini:hidden">{note}</span>}
    </Link>
  );
}
