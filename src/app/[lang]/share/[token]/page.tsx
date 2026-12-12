import { CalendarDays, CalendarPlus, Car, Clock, ExternalLink, Footprints, Lightbulb, TramFront, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { CalendarSubscribe } from "@/components/share/calendar-subscribe";
import { CATEGORY } from "@/components/trip/category";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import { getT } from "@/i18n/server";
import { formatDay, formatRange, normalizeTime, tripLength } from "@/lib/dates";
import { getSharedTrip } from "@/lib/trips/queries";
import type { PlaceInfo, SnapshotActivity, TravelLeg, TravelMode } from "@/lib/trips/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    title: t.trip.shared.title,
    robots: { index: false, follow: false },
    // Keeps the link's secret out of the Referer header when someone opens Google Maps from here.
    referrer: "no-referrer",
  };
}

/** A trip shared through its read-only link: no sign-in, nothing to edit, no money or chat. */
export default async function SharedTripPage({ params }: PageProps<"/[lang]/share/[token]">) {
  const { t } = await getT();
  return (
    <>
      <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur">
        <div className="container-narrow flex h-(--topbar-h) items-center justify-between">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="badge bg-surface shadow-xs">{t.trip.shared.readOnly}</span>
            <LanguageSwitcher />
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
  const { t, locale } = await getT();
  // The language rides along for calendar apps that subscribe (they send no cookie).
  const calendarPath = `/share/${token}/calendar.ics${locale === "en" ? "" : `?lang=${locale}`}`;
  const w = t.trip.shared;

  return (
    <>
      <p className="text-sm text-fg-subtle">{trip.destination}</p>
      <h1 className="page-title mt-0.5">{trip.title}</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="badge">
          <CalendarDays className="size-3.5" aria-hidden />
          {fmt(w.datesDays, {
            dates: formatRange(trip.startDate, trip.endDate, locale),
            days: plural(locale, t.trip.header.days, days),
          })}
        </span>
        <span className="badge">
          <Users className="size-3.5" aria-hidden />
          {plural(locale, w.travelers, trip.travelers)}
        </span>
      </div>
      {snapshot.summary && <p className="mt-4 text-fg-muted">{snapshot.summary}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={calendarPath} download className="btn btn-primary btn-sm">
          <CalendarPlus className="size-4" aria-hidden />
          {w.addToCalendar}
        </a>
        <CalendarSubscribe path={calendarPath} />
      </div>
      <p className="hint mt-2">{w.timesLocal}</p>

      <nav aria-label={w.days} className="mt-6 flex flex-wrap gap-1.5">
        {snapshot.days.map((day) => (
          <a key={day.dayNumber} href={`#day-${day.dayNumber}`} className="chip">
            {fmt(w.dayDate, { day: day.dayNumber, date: formatDay(day.date, locale) })}
          </a>
        ))}
      </nav>

      <div className="mt-6 space-y-8">
        {snapshot.days.map((day) => (
          <section key={day.dayNumber} id={`day-${day.dayNumber}`} className="scroll-mt-20 space-y-3">
            <header className="px-1">
              <p className="text-xs font-medium text-fg-subtle">
                {fmt(w.dayDate, { day: day.dayNumber, date: formatDay(day.date, locale) })}
              </p>
              <h2 className="mt-0.5 text-lg font-bold">{day.title}</h2>
              {day.summary && <p className="mt-1 text-sm text-fg-muted">{day.summary}</p>}
            </header>
            {day.activities.length === 0 ? (
              <p className="card px-4 py-4 text-sm text-fg-muted sm:px-5">{w.nothing}</p>
            ) : (
              <ol className="space-y-2">
                {day.activities.map((activity, i) => {
                  const place = activity.placeId ? places[activity.placeId] : undefined;
                  const prev = day.activities[i - 1];
                  const prevPlace = prev?.placeId ? places[prev.placeId] : undefined;
                  const leg = travel[activity.id];
                  return (
                    <Fragment key={activity.id}>
                      {leg && leg.options.length > 0 && <TravelLine leg={leg} from={prevPlace} to={place} t={t} />}
                      <Stop activity={activity} place={place} t={t} />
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

function Stop({ activity, place, t }: { activity: SnapshotActivity; place?: PlaceInfo; t: Dictionary }) {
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
          <Clock className="size-4 text-fg-subtle" aria-label={t.trip.shared.noTime} />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-start gap-2">
          <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${category.tone}`}>
            <Icon className="size-3.5" aria-label={t.trip.categories[activity.category]} />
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
                {t.trip.timeline.googleMaps} <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
            {activity.costEstimate && <span className="tabular-nums">{activity.costEstimate}</span>}
          </p>
        )}
      </div>
    </li>
  );
}

const MODES: Record<TravelMode, { icon: typeof Car; maps: string }> = {
  walk: { icon: Footprints, maps: "walking" },
  transit: { icon: TramFront, maps: "transit" },
  drive: { icon: Car, maps: "driving" },
};

function formatMinutes(minutes: number, t: Dictionary): string {
  const w = t.trip.timeline;
  if (minutes < 60) return fmt(w.minutes, { m: minutes });
  const rest = minutes % 60;
  return rest ? fmt(w.hoursMinutes, { h: Math.floor(minutes / 60), m: rest }) : fmt(w.hours, { h: minutes / 60 });
}

/** How to get from the previous stop, with a Google Maps directions link. */
function TravelLine({ leg, from, to, t }: { leg: TravelLeg; from?: PlaceInfo; to?: PlaceInfo; t: Dictionary }) {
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
        <span className="sr-only">{t.trip.timeline.gettingHere}</span>
        {leg.options.map((option) => {
          const Icon = MODES[option.mode].icon;
          return (
            <span key={option.mode} className="flex items-center gap-1 tabular-nums">
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {option.transit?.estimated && "≈ "}
              {formatMinutes(option.minutes, t)} {t.trip.timeline.modes[option.mode]}
            </span>
          );
        })}
        {maps && (
          <a href={maps} target="_blank" rel="noreferrer" className="link ml-auto flex items-center gap-1">
            {t.trip.shared.directions} <ExternalLink className="size-3" aria-hidden />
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
