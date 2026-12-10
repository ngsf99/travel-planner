import { CalendarDays, CalendarPlus, Car, Clock, ExternalLink, Footprints, Lightbulb, TramFront, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";

import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { CalendarSubscribe } from "@/components/share/calendar-subscribe";
import { CATEGORY } from "@/components/trip/category";
import { formatDay, formatRange, normalizeTime, tripLength } from "@/lib/dates";
import { getSharedTrip } from "@/lib/trips/queries";
import type { PlaceInfo, SnapshotActivity, TravelLeg, TravelMode } from "@/lib/trips/types";

export const metadata: Metadata = {
  title: "Shared trip",
  robots: { index: false, follow: false },
  // Keeps the link's secret out of the Referer header when someone opens Google Maps from here.
  referrer: "no-referrer",
};

/** A trip shared through its read-only link: no sign-in, nothing to edit, no money or chat. */
export default function SharedTripPage({ params }: PageProps<"/[lang]/share/[token]">) {
  return (
    <>
      <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur">
        <div className="container-narrow flex h-(--topbar-h) items-center justify-between">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="badge bg-surface shadow-xs">Read-only</span>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="container-narrow pt-6 pb-20">
        <Suspense fallback={<SharedSkeleton />}>
          <SharedTrip params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function SharedTrip({ params }: { params: PageProps<"/[lang]/share/[token]">["params"] }) {
  const { token } = await params;
  const data = await getSharedTrip(token);
  if (!data) notFound();
  const { trip, snapshot, places, travel } = data;
  const days = tripLength(trip.startDate, trip.endDate);
  const calendarPath = `/share/${token}/calendar.ics`;

  return (
    <>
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
      </div>
      {snapshot.summary && <p className="mt-4 text-fg-muted">{snapshot.summary}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={calendarPath} download className="btn btn-primary btn-sm">
          <CalendarPlus className="size-4" aria-hidden />
          Add to calendar
        </a>
        <CalendarSubscribe path={calendarPath} />
      </div>
      <p className="hint mt-2">Times are local to the destination. Your calendar shows them in your own time zone.</p>

      <nav aria-label="Days" className="mt-6 flex flex-wrap gap-1.5">
        {snapshot.days.map((day) => (
          <a key={day.dayNumber} href={`#day-${day.dayNumber}`} className="chip">
            Day {day.dayNumber} · {formatDay(day.date)}
          </a>
        ))}
      </nav>

      <div className="mt-6 space-y-8">
        {snapshot.days.map((day) => (
          <section key={day.dayNumber} id={`day-${day.dayNumber}`} className="scroll-mt-20 space-y-3">
            <header className="px-1">
              <p className="text-xs font-medium text-fg-subtle">
                Day {day.dayNumber} · {formatDay(day.date)}
              </p>
              <h2 className="mt-0.5 text-lg font-bold">{day.title}</h2>
              {day.summary && <p className="mt-1 text-sm text-fg-muted">{day.summary}</p>}
            </header>
            {day.activities.length === 0 ? (
              <p className="card px-4 py-4 text-sm text-fg-muted sm:px-5">Nothing planned.</p>
            ) : (
              <ol className="space-y-2">
                {day.activities.map((activity, i) => {
                  const place = activity.placeId ? places[activity.placeId] : undefined;
                  const prev = day.activities[i - 1];
                  const prevPlace = prev?.placeId ? places[prev.placeId] : undefined;
                  const leg = travel[activity.id];
                  return (
                    <Fragment key={activity.id}>
                      {leg && leg.options.length > 0 && <TravelLine leg={leg} from={prevPlace} to={place} />}
                      <Stop activity={activity} place={place} />
                    </Fragment>
                  );
                })}
              </ol>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function Stop({ activity, place }: { activity: SnapshotActivity; place?: PlaceInfo }) {
  const category = CATEGORY[activity.category];
  const Icon = category.icon;
  const start = normalizeTime(activity.startTime);
  const end = normalizeTime(activity.endTime);
  return (
    <li className="card grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 px-4 py-3.5 sm:px-5">
      <div className="text-sm tabular-nums">
        {start ? (
          <>
            <span className="font-semibold">{start}</span>
            {end && <span className="block text-fg-subtle">{end}</span>}
          </>
        ) : (
          <Clock className="size-4 text-fg-subtle" aria-label="No set time" />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-start gap-2">
          <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${category.tone}`}>
            <Icon className="size-3.5" aria-label={category.label} />
          </span>
          <h3 className="font-semibold">{activity.title}</h3>
        </div>
        {activity.description && <p className="mt-1.5 text-sm text-fg-muted">{activity.description}</p>}
        {activity.tips && (
          <p className="mt-1.5 flex gap-1.5 text-sm text-fg-muted">
            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent-strong" aria-hidden />
            {activity.tips}
          </p>
        )}
        {(place || activity.costEstimate) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
            {place && (
              <span className="min-w-0">
                {place.name}
                {place.address && !place.address.startsWith(place.name) && ` · ${place.address}`}
              </span>
            )}
            {place?.googleMapsUri && (
              <a href={place.googleMapsUri} target="_blank" rel="noreferrer" className="link flex items-center gap-1">
                Google Maps <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
            {activity.costEstimate && <span className="tabular-nums">{activity.costEstimate}</span>}
          </p>
        )}
      </div>
    </li>
  );
}

const MODES: Record<TravelMode, { icon: typeof Car; label: string; maps: string }> = {
  walk: { icon: Footprints, label: "walk", maps: "walking" },
  transit: { icon: TramFront, label: "transit", maps: "transit" },
  drive: { icon: Car, label: "drive", maps: "driving" },
};

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
}

/** How to get from the previous stop, with a Google Maps directions link. */
function TravelLine({ leg, from, to }: { leg: TravelLeg; from?: PlaceInfo; to?: PlaceInfo }) {
  const first = leg.options[0];
  const maps =
    from && to
      ? `https://www.google.com/maps/dir/?${new URLSearchParams({
          api: "1",
          origin: from.name,
          origin_place_id: from.id,
          destination: to.name,
          destination_place_id: to.id,
          travelmode: MODES[first.mode].maps,
        })}`
      : null;
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 px-4 py-0.5 text-xs text-fg-muted sm:px-5">
      <span aria-hidden />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="sr-only">Getting here: </span>
        {leg.options.map((option) => {
          const { icon: Icon, label } = MODES[option.mode];
          return (
            <span key={option.mode} className="flex items-center gap-1 tabular-nums">
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {option.transit?.estimated && "≈ "}
              {formatMinutes(option.minutes)} {label}
            </span>
          );
        })}
        {maps && (
          <a href={maps} target="_blank" rel="noreferrer" className="link ml-auto flex items-center gap-1">
            Directions <ExternalLink className="size-3" aria-hidden />
          </a>
        )}
      </p>
    </li>
  );
}

function SharedSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-4 w-32" />
      <div className="skeleton mt-3 h-8 w-2/3" />
      <div className="skeleton mt-4 h-5 w-48 rounded-full" />
      <div className="skeleton mt-8 h-64 rounded-xl" />
      <div className="skeleton mt-5 h-64 rounded-xl" />
    </div>
  );
}
