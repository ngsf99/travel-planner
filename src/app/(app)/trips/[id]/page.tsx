import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DeleteTripButton } from "@/components/trip/delete-trip-button";
import { ShareTripButton } from "@/components/trip/share-trip-button";
import { TripSummary } from "@/components/trip/trip-summary";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { requireUser } from "@/lib/auth/session";
import { hasCalendarAccess } from "@/lib/calendar/google";
import { formatDay, tripLength } from "@/lib/dates";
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
  const start = new Date(`${trip.startDate}T00:00:00Z`);
  const children = data.budget.childAges.length;
  const adults = Math.max(1, trip.travelers - children);
  const when = countdown(trip.startDate, trip.endDate, new Date().toISOString().slice(0, 10));

  // The header sits at the top of the plan column, so the map and assistant start level with it.
  const header = (
    <header className="@container">
      <nav aria-label="Breadcrumb" className="mb-3 flex min-w-0 items-center gap-1 text-sm lg:hidden">
        <Link href="/trips" className="link-muted">
          Trips
        </Link>
        <ChevronRight className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
        <span className="truncate text-fg-subtle" aria-current="page">
          {trip.title}
        </span>
      </nav>
      <div className="flex items-start gap-3.5">
        {/* The start date as a calendar tile. The strip below says it in words, so it's decoration. */}
        <div className="card mt-1 hidden w-14 shrink-0 overflow-hidden text-center @md:block" aria-hidden>
          <p className="bg-fg text-[0.6875rem] leading-5 font-bold tracking-wider text-surface uppercase">
            {start.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
          </p>
          <p className="pt-0.5 pb-1 text-xl font-bold tabular-nums">{start.getUTCDate()}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-fg-muted">
            {[trip.destination !== trip.title && trip.destination, trip.budget].filter(Boolean).join(" · ")}
          </p>
          <h1 className="page-title">
            <span className="text-grad">{trip.title}</span>
          </h1>
          {data.snapshot.summary && <TripSummary text={data.snapshot.summary} />}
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
      </div>

      <dl className="panel-muted mt-4 grid grid-cols-2 gap-x-5 gap-y-3 px-4 py-3 @md:flex">
        <Fact label={`Dates · ${start.getUTCFullYear()}`} wide>
          <span className="whitespace-nowrap">{formatDay(trip.startDate)}</span>
          {days > 1 && (
            <>
              {" → "}
              <span className="whitespace-nowrap">{formatDay(trip.endDate)}</span>
            </>
          )}
        </Fact>
        <Fact label="Length">
          {days} day{days === 1 ? "" : "s"}
          {days > 1 && ` · ${days - 1} night${days === 2 ? "" : "s"}`}
        </Fact>
        <Fact label="Travelers">
          {adults} adult{adults === 1 ? "" : "s"}
          {children > 0 && `, ${children} child${children === 1 ? "" : "ren"}`}
        </Fact>
        <Fact label={when.label}>{when.value}</Fact>
      </dl>
    </header>
  );

  return (
    <TripWorkspace
      header={header}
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
  );
}

/** One labelled fact in the strip under the title. */
function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "@md:flex-[1.7]" : "@md:flex-1"}`}>
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** "Starts in · 277 days", "Happening now · Day 2 of 5", "Ended · 3 days ago". Dates are YYYY-MM-DD. */
function countdown(start: string, end: string, today: string): { label: string; value: string } {
  if (today < start) {
    const until = tripLength(today, start) - 1;
    return until === 1 ? { label: "Starts", value: "Tomorrow" } : { label: "Starts in", value: `${until} days` };
  }
  if (today <= end) {
    return { label: "Happening now", value: `Day ${tripLength(start, today)} of ${tripLength(start, end)}` };
  }
  const ago = tripLength(end, today) - 1;
  return { label: "Ended", value: ago === 1 ? "Yesterday" : `${ago} days ago` };
}

function TripSkeleton() {
  return (
    <div aria-hidden className="split-view">
      <div>
        <div className="skeleton h-8 w-2/3" />
        <div className="skeleton mt-2 h-4 w-3/4" />
        <div className="mt-4 grid gap-3 sm:grid-cols-[1.5fr_1fr]">
          <div className="skeleton h-64 rounded-xl" />
          <div className="grid gap-3">
            <div className="skeleton rounded-xl" />
            <div className="skeleton rounded-xl" />
          </div>
        </div>
        <div className="skeleton mt-4 h-[40vh] rounded-xl" />
      </div>
      <div className="skeleton hidden h-[80vh] rounded-xl lg:block" />
    </div>
  );
}
