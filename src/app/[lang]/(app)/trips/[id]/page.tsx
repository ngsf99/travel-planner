import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DeleteTripButton } from "@/components/trip/delete-trip-button";
import { ShareTripButton } from "@/components/trip/share-trip-button";
import { TripSummary } from "@/components/trip/trip-summary";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { requireUser } from "@/lib/auth/session";
import { hasCalendarAccess } from "@/lib/calendar/google";
import { fmt, plural } from "@/i18n/format";
import { getT } from "@/i18n/server";
import { countdown, countdownText, formatDay, monthShort, tripLength } from "@/lib/dates";
import { getTripWorkspace } from "@/lib/trips/queries";

export default function TripPage({ params }: PageProps<"/[lang]/trips/[id]">) {
  return (
    <div className="container-page">
      <Suspense fallback={<TripSkeleton />}>
        <Trip params={params} />
      </Suspense>
    </div>
  );
}

async function Trip({ params }: { params: PageProps<"/[lang]/trips/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/trips/${id}`);
  const { t, locale } = await getT();
  const [data, calendarConnected] = await Promise.all([
    getTripWorkspace(id, user.id, { t, locale }),
    hasCalendarAccess(user.id),
  ]);
  if (!data) notFound();

  const { trip } = data;
  const days = tripLength(trip.startDate, trip.endDate);
  const start = new Date(`${trip.startDate}T00:00:00Z`);
  const children = data.budget.childAges.length;
  const adults = Math.max(1, trip.travelers - children);
  const h = t.trip.header;
  const when = countdownText(countdown(trip.startDate, trip.endDate, new Date().toISOString().slice(0, 10)), t, locale);

  // The header sits at the top of the plan column, so the map and assistant start level with it.
  const header = (
    <header className="@container">
      <nav aria-label={h.breadcrumb} className="mb-3 flex min-w-0 items-center gap-1 text-sm lg:hidden">
        <Link href="/trips" className="link-muted">
          {h.trips}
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
            {monthShort(trip.startDate, locale)}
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
        <Fact label={fmt(h.datesYear, { year: start.getUTCFullYear() })} wide>
          <span className="whitespace-nowrap">{formatDay(trip.startDate, locale)}</span>
          {days > 1 && (
            <>
              {" → "}
              <span className="whitespace-nowrap">{formatDay(trip.endDate, locale)}</span>
            </>
          )}
        </Fact>
        <Fact label={h.length}>
          {days > 1
            ? fmt(h.lengthWithNights, { days: plural(locale, h.days, days), nights: plural(locale, h.nights, days - 1) })
            : plural(locale, h.days, days)}
        </Fact>
        <Fact label={h.travelers}>
          {children > 0
            ? fmt(t.trips.people, {
                adults: plural(locale, t.trips.adults, adults),
                children: plural(locale, t.trips.children, children),
              })
            : plural(locale, t.trips.adults, adults)}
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
      videos={data.videos}
      videosMissing={data.videosMissing}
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
