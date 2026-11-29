/* eslint-disable @next/next/no-img-element -- cover photos come from an auth-gated redirect route */

import { ArrowRight, CalendarDays, MapPin, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LogoMark } from "@/components/layout/logo";
import { requireUser } from "@/lib/auth/session";
import { formatRange, tripLength } from "@/lib/dates";
import { listTrips, type TripListItem } from "@/lib/trips/queries";

export const metadata: Metadata = { title: "Trips" };

export default function TripsPage() {
  return (
    <div className="container-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Your trips</h1>
          <p className="page-subtitle">Plan, refine and keep every trip in one place.</p>
        </div>
      </header>
      <Link
        href="/trips/new"
        className="composer group mb-10 flex items-center gap-3 p-2.5 pl-3 shadow-sm"
        aria-label="Plan a new trip"
      >
        <LogoMark className="size-9 rounded-full" />
        <span className="min-w-0 flex-1 truncate text-md text-fg-subtle">Where to next? Describe a trip…</span>
        <span className="btn btn-primary group-hover:bg-accent-hover">
          <span className="hidden sm:inline">Start planning</span>
          <ArrowRight className="size-4" aria-hidden />
        </span>
      </Link>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

const statusBadge: Record<string, { label: string; tone: string }> = {
  draft: { label: "Not planned", tone: "" },
  generating: { label: "Planning…", tone: "badge-accent" },
  failed: { label: "Failed", tone: "badge-danger" },
};

async function Dashboard() {
  const user = await requireUser("/trips");
  const trips = await listTrips(user.id);

  if (trips.length === 0) {
    return (
      <div className="card flex flex-col items-center px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
          <MapPin className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg">No trips yet</h2>
        <p className="mt-1 max-w-sm text-fg-muted">
          Tell me where you&apos;re going and you&apos;ll get a day-by-day plan you can refine in chat.
        </p>
        <Link href="/trips/new" className="btn btn-primary mt-6">
          Plan your first trip <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    );
  }

  // Calendar dates are compared as YYYY-MM-DD strings (UTC), like the rest of the app.
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = trips.filter((t) => t.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = trips.filter((t) => t.endDate < today);
  const daysPlanned = trips.filter((t) => t.status === "ready").reduce((sum, t) => sum + tripLength(t.startDate, t.endDate), 0);
  const next = upcoming.find((t) => t.startDate >= today) ?? upcoming[0];
  const daysUntil = next ? tripLength(today, next.startDate) - 1 : null;

  return (
    <div className="space-y-10">
      <dl className="grid grid-cols-3 gap-2 sm:gap-4">
        <Stat label="Upcoming trips" value={String(upcoming.length)} />
        <Stat label="Days planned" value={String(daysPlanned)} />
        <Stat
          label="Next departure"
          value={daysUntil === null ? "—" : daysUntil <= 0 ? "Now" : `${daysUntil} day${daysUntil === 1 ? "" : "s"}`}
          hint={next?.destination}
        />
      </dl>

      {upcoming.length > 0 && <TripSection title="Upcoming" trips={upcoming} />}
      {past.length > 0 && <TripSection title="Past" trips={past} />}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card min-w-0 p-3 sm:p-5">
      <dt className="stat-label text-xs sm:text-sm">{label}</dt>
      <dd className="stat-value mt-1 text-lg sm:text-2xl">{value}</dd>
      {hint && <dd className="mt-0.5 truncate text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

function TripSection({ title, trips }: { title: string; trips: TripListItem[] }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="section-title">{title}</h2>
        <span className="text-sm text-fg-subtle tabular-nums">{trips.length}</span>
      </div>
      <ul className="grid-cards">
        {trips.map((trip) => (
          <li key={trip.id}>
            <TripCard trip={trip} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TripCard({ trip }: { trip: TripListItem }) {
  const days = tripLength(trip.startDate, trip.endDate);
  const badge = statusBadge[trip.status];
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="card group flex h-full flex-col overflow-hidden transition-[box-shadow,border-color] hover:border-border-strong hover:shadow-md"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-surface-muted">
        {trip.coverPhoto ? (
          <img
            src={`/api/places/photo?name=${encodeURIComponent(trip.coverPhoto)}&w=640`}
            alt=""
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-fg-subtle">
            <MapPin className="size-6" aria-hidden />
          </div>
        )}
        {badge && <span className={`badge absolute top-3 left-3 shadow-xs ${badge.tone}`}>{badge.label}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs text-fg-subtle">{trip.destination}</p>
        <h3 className="mt-0.5 text-md leading-snug group-hover:text-accent-strong">{trip.title}</h3>
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-sm text-fg-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" aria-hidden />
            {formatRange(trip.startDate, trip.endDate)}
          </span>
          <span className="tabular-nums">{days}d</span>
          <span className="flex items-center gap-1">
            <Users className="size-3.5" aria-hidden />
            {trip.travelers}
          </span>
        </p>
      </div>
    </Link>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-10" aria-hidden>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-20 rounded-lg sm:h-24" />
        ))}
      </div>
      <div className="grid-cards">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-64 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
