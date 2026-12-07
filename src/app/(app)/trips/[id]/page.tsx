import { CalendarDays, ChevronRight, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DeleteTripButton } from "@/components/trip/delete-trip-button";
import { ShareTripButton } from "@/components/trip/share-trip-button";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { requireUser } from "@/lib/auth/session";
import { hasCalendarAccess } from "@/lib/calendar/google";
import { formatRange, tripLength } from "@/lib/dates";
import { getTripWorkspace } from "@/lib/trips/queries";

export default function TripPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <div className="container-page">
      <Suspense fallback={<TripSkeleton />}>
        <Trip params={params} />
      </Suspense>
    </div>
  );
}

async function Trip({ params }: { params: PageProps<"/trips/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/trips/${id}`);
  const [data, calendarConnected] = await Promise.all([getTripWorkspace(id, user.id), hasCalendarAccess(user.id)]);
  if (!data) notFound();

  const { trip } = data;
  const days = tripLength(trip.startDate, trip.endDate);

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
        <Link href="/trips" className="link-muted">
          Trips
        </Link>
        <ChevronRight className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
        <span className="truncate text-fg-subtle" aria-current="page">
          {trip.title}
        </span>
      </nav>

      <header className="mt-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-fg-subtle">{trip.destination}</p>
          <h1 className="page-title mt-0.5">{trip.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="badge">
              <CalendarDays className="size-3.5" aria-hidden />
              {formatRange(trip.startDate, trip.endDate)} · {days} day{days === 1 ? "" : "s"}
            </span>
            <span className="badge">
              <Users className="size-3.5" aria-hidden />
              {trip.travelers} traveler{trip.travelers === 1 ? "" : "s"}
            </span>
            {trip.budget && (
              <span className="badge">
                <Wallet className="size-3.5" aria-hidden />
                {trip.budget}
              </span>
            )}
          </div>
          {data.snapshot.summary && <p className="mt-4 max-w-3xl text-fg-muted">{data.snapshot.summary}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {trip.status === "ready" && (
            <ShareTripButton
              tripId={trip.id}
              shareToken={trip.shareToken}
              reminderCount={data.bookAhead.rows.filter((r) => !r.dismissed && r.status !== "booked").length}
              googleCalendar={trip.googleCalendar}
              calendarConnected={calendarConnected}
              startDate={trip.startDate}
            />
          )}
          <DeleteTripButton tripId={trip.id} />
        </div>
      </header>

      <TripWorkspace
        trip={trip}
        statusMessage={data.statusMessage}
        snapshot={data.snapshot}
        places={data.places}
        messages={data.messages}
        travel={data.travel}
        travelMissing={data.travelMissing}
        hoursMissing={data.hoursMissing}
        noTransitData={data.noTransitData}
        budget={data.budget}
        homeCurrency={data.homeCurrency}
        profileGaps={data.profileGaps}
        spending={data.spending}
        people={data.people}
        bookAhead={data.bookAhead}
      />
    </>
  );
}

function TripSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-4 w-40" />
      <div className="skeleton mt-4 h-8 w-2/3" />
      <div className="mt-3 flex gap-2">
        <div className="skeleton h-5 w-36 rounded-full" />
        <div className="skeleton h-5 w-24 rounded-full" />
      </div>
      <div className="split-view mt-6">
        <div className="skeleton h-[60vh] rounded-lg" />
        <div className="skeleton h-[60vh] rounded-xl" />
      </div>
    </div>
  );
}
