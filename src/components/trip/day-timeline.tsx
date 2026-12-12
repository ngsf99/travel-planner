"use client";

/* eslint-disable @next/next/no-img-element -- photos come from an auth-gated redirect route */

import {
  AlertTriangle,
  Bus,
  CableCar,
  Car,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Footprints,
  Info,
  Lightbulb,
  LoaderCircle,
  Banknote,
  CalendarCheck,
  CircleCheck,
  Pencil,
  Play,
  Ship,
  Star,
  TrainFront,
  TrainFrontTunnel,
  TramFront,
  Wallet,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";

import { useT } from "@/i18n/client";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import { paymentStatus, shortDate } from "@/lib/budget/payment-text";
import { normalizeTime } from "@/lib/dates";
import { type HoursIssue, weekHours } from "@/lib/hours/check";
import { formatMoneyExact, formatMoneyRange } from "@/lib/money";
import { setStopCost } from "@/lib/trips/actions";
import type {
  BookAheadRow,
  BudgetSummary,
  Money,
  PaymentItem,
  Person,
  PlaceInfo,
  PlaceVideo,
  SnapshotActivity,
  SnapshotDay,
  TransitStep,
  TransitVehicle,
  TravelLeg,
  TravelMode,
  TravelOption,
} from "@/lib/trips/types";

import { BookingForm } from "./booking-form";
import { CATEGORY } from "./category";

type Props = {
  tripId: string;
  day: SnapshotDay;
  places: Record<string, PlaceInfo>;
  numbers: Map<string, number>;
  /** Getting to each stop from the previous one, keyed by the arriving activity's id. */
  travel: Record<string, TravelLeg>;
  /** "loading" while travel times are being fetched, an error message, or null. */
  travelStatus: string | null;
  /** Short YouTube videos per place id. */
  videos: Record<string, PlaceVideo[]>;
  /** "loading" while videos are being searched, an error message, or null. */
  videosStatus: string | null;
  /** Japan: Google's API has no train or bus routes there (transit is Claude's estimate). */
  noTransitData: boolean;
  /** Stops planned while their place is closed, and the chat fix for each. */
  hours: {
    issues: Record<string, HoursIssue>;
    /** "loading" while hours are fetched, an error message, or null. */
    status: string | null;
    /** Stops whose fix was already sent to the chat. */
    sent: string[];
    onFix: (activity: SnapshotActivity) => void;
  };
  /** Claude's prices for stops the plan doesn't price, by activity id. */
  stopGuesses: BudgetSummary["stopGuesses"];
  /** The traveler's bookings for stops, by activity id. */
  bookings: Record<string, PaymentItem>;
  /** Stops usually paid in cash. */
  cashStops: string[];
  /** Stops to book before the trip (not yet booked or skipped), by activity id. */
  bookAhead: Record<string, BookAheadRow>;
  /** What the booking form needs to work out a booking's whole amount. */
  booking: { currency: string; travelers: number; nights: number; days: number; people: Person[] };
  /** Opens the spending form for a stop. */
  onLogSpending: (activity: SnapshotActivity) => void;
  /** Estimated spend per person that day (stops, meals, getting around), once costs are known. */
  dayCost?: { currency: string; perPerson?: Money; cash?: Money; spent?: number; limit?: "may" | "over" };
  focusId: string | null;
  onFocus: (id: string) => void;
};

export function DayTimeline({
  tripId,
  day,
  places,
  numbers,
  travel,
  travelStatus,
  videos,
  videosStatus,
  noTransitData,
  hours,
  stopGuesses,
  bookings,
  cashStops,
  bookAhead,
  booking,
  onLogSpending,
  dayCost,
  focusId,
  onFocus,
}: Props) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  const count = day.activities.length;
  const byId = new Map(day.activities.map((a) => [a.id, a]));
  const clashes = day.activities.filter((a) => hours.issues[a.id]).length;
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3 px-1 pt-1">
        <div className="min-w-0">
          <h2 className="text-lg">{day.title}</h2>
          {day.summary && <p className="mt-0.5 text-fg-muted">{day.summary}</p>}
          {travelStatus === "loading" ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-subtle" aria-live="polite">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> {tl.addingTravel}
            </p>
          ) : (
            travelStatus && <p className="mt-1.5 text-xs text-warning">{travelStatus}</p>
          )}
          {hours.status && hours.status !== "loading" && <p className="mt-1.5 text-xs text-warning">{hours.status}</p>}
          {videosStatus && videosStatus !== "loading" && <p className="mt-1.5 text-xs text-warning">{videosStatus}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="badge bg-surface shadow-xs tabular-nums">
            {plural(locale, tl.stops, count)}
          </span>
          {clashes > 0 && (
            <span className="badge badge-warning h-5 text-[0.6875rem]" title={tl.clashesTitle}>
              <Clock className="size-3" aria-hidden />
              {plural(locale, tl.clashes, clashes)}
            </span>
          )}
          {dayCost?.limit && (
            <span
              className={`badge h-5 text-[0.6875rem] ${dayCost.limit === "over" ? "badge-danger" : "badge-warning"}`}
              title={tl.limitTitle}
            >
              {dayCost.limit === "over" ? tl.overLimit : tl.mayGoOver}
            </span>
          )}
          {dayCost?.perPerson && dayCost.perPerson.max > 0 && (
            <span className="text-xs text-fg-subtle tabular-nums" title={tl.perPersonTitle}>
              {fmt(tl.perPerson, { amount: formatMoneyRange(dayCost.perPerson, dayCost.currency, locale) })}
            </span>
          )}
          {dayCost?.spent !== undefined && dayCost.spent > 0 && (
            <span className="text-xs font-semibold text-fg tabular-nums" title={tl.spentTitle}>
              {fmt(tl.spent, { amount: formatMoneyExact(Math.round(dayCost.spent), dayCost.currency, locale) })}
            </span>
          )}
          {dayCost?.cash && dayCost.cash.max > 0 && (
            <span className="text-xs text-fg-subtle tabular-nums" title={tl.cashTitle}>
              {fmt(tl.cash, { amount: formatMoneyRange(dayCost.cash, dayCost.currency, locale) })}
            </span>
          )}
        </div>
      </div>

      {count === 0 ? (
        <p className="card px-5 py-12 text-center text-fg-muted">{tl.empty}</p>
      ) : (
        <ol className="space-y-2">
          {day.activities.map((activity) => {
            const leg = travel[activity.id];
            const from = leg ? byId.get(leg.fromActivityId) : undefined;
            return (
              <Fragment key={activity.id}>
                {leg && from && (
                  <TravelRow
                    leg={leg}
                    from={from}
                    to={activity}
                    fromPlace={from.placeId ? places[from.placeId] : undefined}
                    toPlace={activity.placeId ? places[activity.placeId] : undefined}
                    noTransitData={noTransitData}
                  />
                )}
                <ActivityRow
                  tripId={tripId}
                  guess={stopGuesses[activity.id]}
                  bookingItem={bookings[activity.id]}
                  cash={cashStops.includes(activity.id)}
                  bookAhead={bookAhead[activity.id]}
                  hoursIssue={hours.issues[activity.id]}
                  hoursFixSent={hours.sent.includes(activity.id)}
                  onFixHours={() => hours.onFix(activity)}
                  bookingContext={booking}
                  onLogSpending={() => onLogSpending(activity)}
                  activity={activity}
                  place={activity.placeId ? places[activity.placeId] : undefined}
                  videos={activity.placeId ? videos[activity.placeId] : undefined}
                  number={numbers.get(activity.id)}
                  focused={focusId === activity.id}
                  onFocus={() => onFocus(activity.id)}
                />
              </Fragment>
            );
          })}
        </ol>
      )}
    </div>
  );
}

const MODE_ICONS: Record<TravelMode, typeof Car> = { walk: Footprints, transit: TramFront, drive: Car };

const VEHICLES: Record<TransitVehicle, typeof Car> = {
  bus: Bus,
  train: TrainFront,
  subway: TrainFrontTunnel,
  tram: TramFront,
  ferry: Ship,
  other: CableCar,
};

/**
 * Plain line between two stop cards: how long it takes to get there and a warning if the gap is
 * too short. Public transport also shows its steps like Google Maps (walk › 14 › U2 › walk), and
 * expands to each line, direction, stops and minutes.
 */
function TravelRow({
  leg,
  from,
  to,
  fromPlace,
  toPlace,
  noTransitData,
}: {
  leg: TravelLeg;
  from: SnapshotActivity;
  to: SnapshotActivity;
  fromPlace?: PlaceInfo;
  toPlace?: PlaceInfo;
  noTransitData: boolean;
}) {
  const { t } = useT();
  const tl = t.trip.timeline;
  if (leg.options.length === 0) return null;
  const gap = minutesBetween(from.endTime, to.startTime);
  // A travel stop ("Drive to the trailhead", "Arrive at the airport") already plans the journey,
  // and it often runs straight into the next stop, so don't second-guess it.
  const plannedTravel = from.category === "transport" || to.category === "transport";
  // Otherwise warn when even the quickest way there takes noticeably longer than the plan allows.
  const tight = !plannedTravel && gap !== null && leg.fastestMinutes !== null && leg.fastestMinutes > gap + 5;
  const transit = leg.options.find((o) => o.transit?.steps.some((step) => step.kind === "ride"))?.transit;
  const steps = transit?.steps;
  // Google Maps has the exact route, including Japanese trains and buses, which its API doesn't share:
  // open those legs in transit mode unless it's a short walk.
  const firstMode = leg.options[0]?.mode ?? "walk";
  const mapsMode: TravelMode = transit || (noTransitData && firstMode !== "walk") ? "transit" : firstMode;
  const mapsUrl = fromPlace && toPlace ? directionsUrl(fromPlace, toPlace, mapsMode) : null;

  const summary = (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fg-muted">
      <span className="sr-only">{tl.gettingHere}</span>
      {leg.options.map((option) => (
        <OptionSummary key={option.mode} option={option} />
      ))}
      {tight && (
        <span className="flex items-center gap-1 font-semibold text-warning">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          {gap <= 0 ? tl.noTime : fmt(tl.onlyMinutes, { minutes: gap })}
        </span>
      )}
      <span className="ml-auto flex items-center gap-2">
        {mapsUrl && (
          <a href={mapsUrl} target="_blank" rel="noreferrer" className="link flex items-center gap-1 text-xs">
            {tl.googleMaps} <ExternalLink className="size-3" aria-hidden />
          </a>
        )}
        {steps && <ChevronDown className="size-3.5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />}
      </span>
    </p>
  );

  return (
    <li className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 px-4 py-0.5 text-xs sm:grid-cols-[3.25rem_minmax(0,1fr)] sm:px-5">
      <span aria-hidden />
      {steps ? (
        <details className="group min-w-0">
          <summary className="cursor-pointer list-none space-y-1.5 [&::-webkit-details-marker]:hidden">
            {summary}
            <StepStrip steps={steps} />
          </summary>
          <RideList steps={steps} />
          {transit?.estimated && (
            <p className="mt-2 flex gap-1.5 rounded-md bg-surface px-3 py-2 text-fg-muted shadow-xs">
              <Info className="mt-px size-3.5 shrink-0 text-accent-strong" aria-hidden />
              <span>{tl.estimatedRoute}</span>
            </p>
          )}
        </details>
      ) : (
        summary
      )}
    </li>
  );
}

function OptionSummary({ option }: { option: TravelOption }) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  const Icon = MODE_ICONS[option.mode];
  const transfers = option.transit?.steps.some((step) => step.kind === "ride") ? option.transit.transfers : null;
  return (
    <span className="flex items-center gap-1 tabular-nums">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {option.transit?.estimated && "≈ "}
      {formatMinutes(option.minutes, t)} {tl.modes[option.mode]}
      {option.mode === "walk" && <span className="text-fg-subtle">· {formatKm(option.meters)}</span>}
      {transfers !== null && (
        <span className="text-fg-subtle">
          · {transfers === 0 ? tl.direct : plural(locale, tl.transfers, transfers)}
        </span>
      )}
      {option.transit?.estimated && (
        <span className="badge h-4 px-1.5 text-[0.625rem]" title={tl.estimateTitle}>
          {tl.estimate}
        </span>
      )}
    </span>
  );
}

/** walk 4 › [14] › [U2] › walk 2, like the route list in Google Maps. */
function StepStrip({ steps }: { steps: TransitStep[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1" aria-hidden>
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight className="size-3 shrink-0 text-fg-subtle" />}
          {step.kind === "walk" ? (
            <span className="flex items-center gap-0.5 text-fg-subtle tabular-nums">
              <Footprints className="size-3.5" />
              {step.minutes}
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <VehicleIcon vehicle={step.vehicle} />
              <LineChip step={step} />
            </span>
          )}
        </Fragment>
      ))}
    </span>
  );
}

function RideList({ steps }: { steps: TransitStep[] }) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  // Station and line names as signed in Japanese, when the estimate has them.
  const names = (step: Extract<TransitStep, { kind: "ride" }>) => (locale === "ja" && step.ja ? step.ja : step);
  return (
    <ol className="mt-2.5 space-y-2 rounded-md bg-surface px-3 py-2.5 shadow-xs">
      {steps.map((step, i) =>
        step.kind === "walk" ? (
          <li key={i} className="flex items-center gap-1.5 text-fg-subtle tabular-nums">
            <Footprints className="size-3.5 shrink-0" aria-hidden />
            {fmt(tl.walk, { time: formatMinutes(step.minutes, t) })}
            {step.meters > 0 && ` · ${formatKm(step.meters)}`}
          </li>
        ) : (
          <li key={i} className="space-y-0.5">
            <p className="flex flex-wrap items-center gap-1.5 text-fg">
              <VehicleIcon vehicle={step.vehicle} />
              <LineChip step={step} />
              {names(step).lineName && names(step).lineName !== step.line && (
                <span className="font-medium">{names(step).lineName}</span>
              )}
              {names(step).headsign && (
                <span className="text-fg-muted">{fmt(tl.towards, { headsign: names(step).headsign! })}</span>
              )}
            </p>
            <p className="text-fg-muted tabular-nums">
              {names(step).from} → {names(step).to}
              {step.stops !== null && ` · ${plural(locale, tl.rideStops, step.stops)}`} · {formatMinutes(step.minutes, t)}
            </p>
          </li>
        ),
      )}
    </ol>
  );
}

function VehicleIcon({ vehicle }: { vehicle: TransitVehicle }) {
  const { t } = useT();
  const Icon = VEHICLES[vehicle];
  return <Icon className="size-3.5 shrink-0 text-fg-muted" aria-label={t.trip.timeline.vehicles[vehicle]} />;
}

/** The line's short name in its own colours when the operator publishes them. */
function LineChip({ step }: { step: Extract<TransitStep, { kind: "ride" }> }) {
  const { locale } = useT();
  return (
    <span
      className={`rounded-xs px-1.5 py-px text-[0.6875rem] leading-4 font-bold ${step.color ? "" : "bg-fg text-surface"}`}
      style={step.color ? { backgroundColor: step.color, color: step.textColor ?? "#ffffff" } : undefined}
    >
      {locale === "ja" && step.ja?.line ? step.ja.line : step.line}
    </span>
  );
}

/** Google Maps directions between two places (Maps URLs: free, no key, opens the app on phones). */
function directionsUrl(from: PlaceInfo, to: PlaceInfo, mode: TravelMode): string {
  const params = new URLSearchParams({
    api: "1",
    origin: from.name,
    origin_place_id: from.id,
    destination: to.name,
    destination_place_id: to.id,
    travelmode: { walk: "walking", transit: "transit", drive: "driving" }[mode],
  });
  return `https://www.google.com/maps/dir/?${params}`;
}

/** Minutes from one "HH:MM" to a later one on the same day, or null if either is missing. */
function minutesBetween(from: string | null, to: string | null): number | null {
  const a = normalizeTime(from);
  const b = normalizeTime(to);
  if (!a || !b) return null;
  const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return toMinutes(b) - toMinutes(a);
}

function formatMinutes(minutes: number, t: Dictionary): string {
  const tl = t.trip.timeline;
  if (minutes < 60) return fmt(tl.minutes, { m: minutes });
  const rest = minutes % 60;
  return rest ? fmt(tl.hoursMinutes, { h: Math.floor(minutes / 60), m: rest }) : fmt(tl.hours, { h: minutes / 60 });
}

function formatKm(meters: number): string {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
}

function ActivityRow({
  tripId,
  guess,
  bookingItem,
  cash,
  bookAhead,
  hoursIssue,
  hoursFixSent,
  onFixHours,
  bookingContext,
  onLogSpending,
  activity,
  place,
  videos,
  number,
  focused,
  onFocus,
}: {
  tripId: string;
  guess?: BudgetSummary["stopGuesses"][string];
  bookingItem?: PaymentItem;
  cash: boolean;
  bookAhead?: BookAheadRow;
  hoursIssue?: HoursIssue;
  hoursFixSent: boolean;
  onFixHours: () => void;
  bookingContext: { currency: string; travelers: number; nights: number; days: number; people: Person[] };
  onLogSpending: () => void;
  activity: SnapshotActivity;
  place?: PlaceInfo;
  videos?: PlaceVideo[];
  number?: number;
  focused: boolean;
  onFocus: () => void;
}) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  const ref = useRef<HTMLLIElement>(null);
  const meta = CATEGORY[activity.category];
  const Icon = meta.icon;
  const hours = place ? weekHours(place, t.trip.hours, locale) : [];

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [focused]);

  return (
    <li
      ref={ref}
      onClick={onFocus}
      aria-current={focused ? "true" : undefined}
      className={`card grid cursor-pointer grid-cols-[3rem_minmax(0,1fr)] gap-x-3 px-4 py-4 transition-[background-color,box-shadow] sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] sm:px-5 ${
        focused ? "bg-accent-soft shadow-none" : "hover:shadow-md"
      }`}
    >

      <div className="pt-0.5 text-xs leading-5 font-semibold tabular-nums">
        <div className="text-fg">{activity.startTime ?? ""}</div>
        <div className="text-fg-subtle">{activity.endTime ?? ""}</div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {number !== undefined && (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fg text-[0.6875rem] font-semibold text-surface tabular-nums">
              {number}
            </span>
          )}
          <h3 className="text-base leading-snug">{activity.title}</h3>
          <span className={`badge h-5 ${meta.tone}`}>
            <Icon className="size-3" aria-hidden />
            {t.trip.categories[activity.category]}
          </span>
          {bookAhead && (
            <span
              className={`badge h-5 text-[0.6875rem] ${bookAhead.status === "late" ? "badge-danger" : "badge-warning"}`}
              title={fmt(tl.bookAheadTitle, {
                need: bookAhead.need === "must" ? tl.mustBook : tl.bookingRecommended,
                date: shortDate(bookAhead.bookBy, locale),
              })}
            >
              <CalendarCheck className="size-3" aria-hidden /> {tl.bookAhead}
            </span>
          )}
          {hoursIssue && (
            <span
              className={`badge h-5 text-[0.6875rem] ${hoursIssue.severity === "danger" ? "badge-danger" : "badge-warning"}`}
            >
              <Clock className="size-3" aria-hidden /> {hoursIssue.short}
            </span>
          )}
        </div>

        {hoursIssue && (
          <div
            className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md px-2.5 py-2 text-sm ${
              hoursIssue.severity === "danger" ? "bg-danger-soft" : "bg-warning-soft"
            }`}
          >
            <p className="flex min-w-0 flex-1 gap-1.5">
              <AlertTriangle
                className={`mt-0.5 size-3.5 shrink-0 ${hoursIssue.severity === "danger" ? "text-danger" : "text-warning"}`}
                aria-hidden
              />
              <span>
                <span className="font-semibold text-fg">{hoursIssue.message}</span>
                <span className="text-fg-muted">{tl.hoursSource}</span>
              </span>
            </p>
            {hoursFixSent ? (
              <span className="flex items-center gap-1 text-xs text-fg-muted" aria-live="polite">
                <CircleCheck className="size-3.5" aria-hidden /> {tl.sentToAssistant}
              </span>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFixHours();
                }}
                className="btn btn-soft btn-sm"
              >
                {tl.fixInChat}
              </button>
            )}
          </div>
        )}

        {activity.description && <p className="mt-1.5 text-fg-muted">{activity.description}</p>}
        {activity.tips && (
          <p className="mt-2 flex gap-1.5 text-sm text-fg-muted">
            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
            {activity.tips}
          </p>
        )}

        {videos && videos.length > 0 && <StopVideos videos={videos} place={activity.title} />}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fg-muted">
            {bookingItem ? null : (
              <StopPrice key={activity.costEstimate ?? ""} tripId={tripId} activity={activity} guess={guess} />
            )}
            {cash && (
              <span className="badge badge-warning h-5 text-[0.6875rem]" title={tl.cashUsual}>
                <Banknote className="size-3" aria-hidden /> {tl.cashBadge}
              </span>
            )}
            <StopBooking tripId={tripId} activity={activity} item={bookingItem} context={bookingContext} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLogSpending();
              }}
              className="link-muted text-xs"
            >
              {tl.logSpending}
            </button>
            {place?.rating != null && (
              <span className="flex items-center gap-1 tabular-nums">
                <Star className="size-3.5 fill-current text-warning" aria-hidden />
                {place.rating.toFixed(1)}
              </span>
            )}
            {place?.googleMapsUri && (
              <a
                href={place.googleMapsUri}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="link flex items-center gap-1 text-xs"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                {place.name}
              </a>
            )}
            {hours.length > 0 && (
              <details className="w-full" onClick={(e) => e.stopPropagation()}>
                <summary className="link-muted flex w-fit cursor-pointer list-none items-center gap-1">
                  <Clock className="size-3.5" aria-hidden /> {tl.openingHours}
                </summary>
                <ul className="panel-muted mt-2 space-y-0.5 px-3 py-2">
                  {hours.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            )}
        </div>
      </div>

      {place?.photoName && (
        <img
          src={`/api/places/photo?name=${encodeURIComponent(place.photoName)}&w=320`}
          alt=""
          loading="lazy"
          className="hidden size-20 shrink-0 rounded-lg bg-surface-muted object-cover sm:block"
        />
      )}
    </li>
  );
}

/**
 * Up to two short YouTube videos about the stop. Only thumbnails load until one is played; then
 * it plays in the card (youtube-nocookie, so nothing is stored until it plays).
 */
function StopVideos({ videos, place }: { videos: PlaceVideo[]; place: string }) {
  const { t } = useT();
  const tl = t.trip.timeline;
  const [playing, setPlaying] = useState<PlaceVideo | null>(null);

  if (playing) {
    return (
      <div className="mt-3 max-w-md" onClick={(e) => e.stopPropagation()}>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${playing.id}?autoplay=1&rel=0&playsinline=1`}
          title={playing.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full rounded-lg bg-surface-muted"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
          <p className="min-w-0">
            <span className="font-semibold text-fg">{playing.title}</span>
            <span className="text-fg-subtle"> · {playing.channel}</span>
          </p>
          <button type="button" onClick={() => setPlaying(null)} className="btn btn-soft btn-sm shrink-0">
            <X className="size-3.5" aria-hidden /> {tl.closeVideo}
          </button>
        </div>
      </div>
    );
  }

  return (
    <ul className="mt-3 grid max-w-md grid-cols-2 gap-2" aria-label={fmt(tl.videos, { place })}>
      {videos.map((video) => (
        <li key={video.id} className="min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPlaying(video);
            }}
            aria-label={fmt(tl.playVideo, { title: video.title, channel: video.channel })}
            className="group/video block w-full text-left"
          >
            <span className="relative block overflow-hidden rounded-lg bg-surface-muted">
              <img
                src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`}
                alt=""
                loading="lazy"
                className="aspect-video w-full object-cover transition-transform duration-300 group-hover/video:scale-105"
              />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white transition-transform group-hover/video:scale-110">
                  <Play className="ml-0.5 size-4 fill-current" aria-hidden />
                </span>
              </span>
            </span>
            <span className="mt-1 line-clamp-2 text-xs font-semibold text-fg">{video.title}</span>
            <span className="block truncate text-xs text-fg-subtle">{video.channel}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * A stop's price note, with the traveler's own price on demand ("¥2,500 pp", "€30 for both").
 * Saved as the stop's cost note and read into the budget like the planner's.
 */
function StopPrice({
  tripId,
  activity,
  guess,
}: {
  tripId: string;
  activity: SnapshotActivity;
  /** Claude's price when the plan's note gives none. */
  guess?: BudgetSummary["stopGuesses"][string];
}) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(activity.costEstimate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function open(e: React.MouseEvent) {
    e.stopPropagation();
    setValue(activity.costEstimate ?? "");
    setError(null);
    setEditing(true);
  }

  const guessText = guess
    ? guess.max === 0
      ? tl.free
      : `≈ ${formatMoneyRange(guess, guess.currency, locale)}${guess.per === "person" ? tl.pp : ""}`
    : null;

  if (!editing && guessText) {
    return (
      <span className="flex items-center gap-1">
        <Wallet className="size-3.5" aria-hidden />
        {activity.costEstimate && <span className="text-fg-subtle">{activity.costEstimate} ·</span>}
        <span className="tabular-nums">{guessText}</span>
        <span className="badge h-4 px-1.5 text-[0.625rem]" title={tl.guessTitle}>
          {tl.estimate}
        </span>
        <button
          type="button"
          onClick={open}
          aria-label={fmt(tl.editPriceOf, { title: activity.title })}
          title={tl.enterPrice}
          className="rounded-full p-1 text-fg-subtle transition-colors hover:bg-surface-muted hover:text-fg"
        >
          <Pencil className="size-3" aria-hidden />
        </button>
      </span>
    );
  }

  if (!editing) {
    return activity.costEstimate ? (
      <span className="flex items-center gap-1">
        <Wallet className="size-3.5" aria-hidden />
        {activity.costEstimate}
        <button
          type="button"
          onClick={open}
          aria-label={fmt(tl.editPriceOf, { title: activity.title })}
          title={tl.editPrice}
          className="rounded-full p-1 text-fg-subtle transition-colors hover:bg-surface-muted hover:text-fg"
        >
          <Pencil className="size-3" aria-hidden />
        </button>
      </span>
    ) : (
      <button type="button" onClick={open} className="link-muted flex items-center gap-1 text-xs">
        <Wallet className="size-3.5" aria-hidden /> {tl.addPrice}
      </button>
    );
  }

  return (
    <form
      className="flex w-full flex-wrap items-center gap-2"
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startSaving(async () => {
          const result = await setStopCost(tripId, { activityId: activity.id, text: value });
          if (result.error) setError(result.error);
          else setEditing(false);
        });
      }}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        aria-label={fmt(tl.priceOf, { title: activity.title })}
        placeholder={tl.pricePlaceholder}
        maxLength={120}
        className="input h-8 w-60 max-w-full text-xs"
        autoFocus
      />
      <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
        {saving && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />}
        {tl.save}
      </button>
      <button type="button" disabled={saving} onClick={() => setEditing(false)} className="btn btn-ghost btn-sm">
        {tl.cancel}
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** "Mark as booked" for a stop, or its booking: price, what's paid or due, confirmation. */
function StopBooking({
  tripId,
  activity,
  item,
  context,
}: {
  tripId: string;
  activity: SnapshotActivity;
  item?: PaymentItem;
  context: { currency: string; travelers: number; nights: number; days: number; people: Person[] };
}) {
  const { t, locale } = useT();
  const tl = t.trip.timeline;
  const [open, setOpen] = useState(false);

  if (open) {
    return (
      <div className="panel-muted w-full px-3 py-3 text-sm text-fg">
        <BookingForm
          tripId={tripId}
          itemKey={`stop:${activity.id}`}
          label={activity.title}
          booking={item ?? null}
          fallback={item?.basis ?? null}
          kind="stop"
          currency={context.currency}
          travelers={context.travelers}
          nights={context.nights}
          days={context.days}
          people={context.people}
          onDone={() => setOpen(false)}
        />
      </div>
    );
  }

  if (!item) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="link-muted text-xs"
      >
        {tl.markBooked}
      </button>
    );
  }

  const tone = item.status === "overdue" ? "text-danger" : item.status === "paid" ? "text-success" : "text-fg-muted";
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="badge badge-success h-5 text-[0.6875rem]">
        <CircleCheck className="size-3" aria-hidden /> {tl.booked}
      </span>
      <span className="tabular-nums text-fg">{formatMoneyExact(item.total, item.basis.currency, locale)}</span>
      <span className={tone}>· {paymentStatus(item, t, locale)}</span>
      {item.confirmation && <span>· #{item.confirmation}</span>}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="link text-xs"
      >
        {tl.editBooking}
      </button>
    </span>
  );
}
