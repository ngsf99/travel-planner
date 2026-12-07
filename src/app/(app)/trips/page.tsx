import { ArrowRight, MapPin, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LogoMark } from "@/components/layout/logo";
import { TripCards, TripList } from "@/components/trips/trip-views";
import { TripsViewToggle } from "@/components/trips/trips-view-toggle";
import { requireUser } from "@/lib/auth/session";
import { tripLength } from "@/lib/dates";
import { listTripOverviews } from "@/lib/trips/queries";

export const metadata: Metadata = { title: "Trips" };

export default function TripsPage() {
  return (
    <div className="container-page">
      <header className="page-header items-end">
        <div className="min-w-0">
          <h1 className="page-title">Your trips</h1>
          <p className="page-subtitle">Plan, refine and keep every trip in one place.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <TripsViewToggle />
          {/* Below lg the top bar already has this button. */}
          <Link href="/trips/new" className="btn btn-primary max-lg:hidden">
            <Plus className="size-4" strokeWidth={2.5} aria-hidden />
            New trip
          </Link>
        </div>
      </header>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
      <Link
        href="/trips/new"
        className="composer group mt-10 flex items-center gap-3 p-2.5 pl-3 shadow-sm"
        aria-label="Plan a new trip"
      >
        <LogoMark className="size-9 rounded-full" />
        <span className="min-w-0 flex-1 truncate text-md text-fg-subtle">Where to next? Describe a trip…</span>
        <span className="btn btn-primary group-hover:brightness-105">
          <span className="hidden sm:inline">Start planning</span>
          <ArrowRight className="size-4" aria-hidden />
        </span>
      </Link>
    </div>
  );
}

async function Dashboard() {
  const user = await requireUser("/trips");
  const trips = await listTripOverviews(user.id);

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

  return (
    <>
      <p className="-mt-2 mb-5 text-sm text-fg-muted tabular-nums">
        {upcoming.length} upcoming · {daysPlanned} day{daysPlanned === 1 ? "" : "s"} planned
      </p>
      {/* Both layouts are rendered; <html data-trips-view> (lib/trips-view.ts) picks one in CSS. */}
      <div className="trips-list:hidden">
        <TripCards upcoming={upcoming} past={past} today={today} />
      </div>
      <div className="hidden trips-list:block">
        <TripList upcoming={upcoming} past={past} today={today} />
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-8" aria-hidden>
      <div className="skeleton h-64 rounded-xl" />
      <div className="grid-cards">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-64 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
