"use client";

import { Plus, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { formatDay } from "@/lib/dates";
import { hoursFixMessage, hoursIssues } from "@/lib/hours/check";
import {
  fillBookAheadAdvice,
  fillCostEstimates,
  fillOpeningHours,
  fillStopGuesses,
  fillTravelTimes,
  fillTripExtras,
} from "@/lib/trips/actions";
import type {
  ActivityCategory,
  BookAheadRow,
  BudgetSummary,
  ChatMessageView,
  Expense,
  ExpenseCategory,
  Money,
  ItinerarySnapshot,
  Person,
  PlaceInfo,
  SpendingSummary,
  TravelLeg,
  TripMeta,
} from "@/lib/trips/types";

import { BookAheadDetails, BookAheadTile } from "./book-ahead-card";
import { BudgetDetails, BudgetTile } from "./budget-card";

import { ChatPanel } from "./chat-panel";
import { DayMap, type MapPoint, type MapRoute } from "./day-map";
import { DayTimeline } from "./day-timeline";
import { GeneratePanel } from "./generate-panel";
import { ExpenseForm, ExpenseSheet, type ExpenseDraft } from "./expense-form";
import { FinishingChecklist, type FinishingItem, fillState } from "./finishing-checklist";
import { useBackgroundFill } from "./use-background-fill";
import { useTripWeather, WeatherDetails, WeatherTile } from "./weather-card";

/** The tile whose details are open under the overview. */
type Panel = "budget" | "weather" | "book";

type Props = {
  /** The trip's title, dates and actions, rendered by the page. */
  header: React.ReactNode;
  trip: TripMeta;
  statusMessage: string | null;
  snapshot: ItinerarySnapshot;
  places: Record<string, PlaceInfo>;
  messages: ChatMessageView[];
  travel: Record<string, TravelLeg>;
  travelMissing: number;
  hoursMissing: number;
  noTransitData: boolean;
  budget: BudgetSummary;
  homeCurrency: string;
  profileGaps: { homeAirport: boolean; passport: boolean; cardFee: boolean };
  spending: SpendingSummary | null;
  people: Person[];
  bookAhead: { rows: BookAheadRow[]; pending: boolean };
};

/** What a stop's spending is usually logged as. */
const EXPENSE_CATEGORY_OF: Record<ActivityCategory, ExpenseCategory> = {
  food: "food",
  nightlife: "food",
  sight: "tickets",
  activity: "tickets",
  shopping: "shopping",
  transport: "transport",
  lodging: "stay",
  rest: "other",
  other: "other",
};

export function TripWorkspace({
  header,
  trip,
  statusMessage,
  snapshot,
  places,
  messages,
  travel,
  travelMissing,
  hoursMissing,
  noTransitData,
  budget,
  homeCurrency,
  profileGaps,
  spending,
  people,
  bookAhead,
}: Props) {
  const { t, locale } = useT();
  const w = t.trip.workspace;
  const offline = w.offline;
  const [sheet, setSheet] = useState<{ expense: Expense | null; draft: ExpenseDraft } | null>(null);
  const chatSend = useRef<((text: string) => boolean) | null>(null);
  // The estimate when "Make it cheaper" was asked, to show what it saved once the change lands.
  const [cheaper, setCheaper] = useState<{ total: Money; updatedAt: string; messages: number } | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [cheaperOpen, setCheaperOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState(1);
  const [focusId, setFocusId] = useState<string | null>(null);
  const travelStatus = useBackgroundFill(trip, travelMissing, fillTravelTimes, offline.travel);
  const hoursStatus = useBackgroundFill(trip, hoursMissing, fillOpeningHours, offline.hours);
  // Stops whose fix was sent to the chat, until the plan changes.
  const [hoursFixSent, setHoursFixSent] = useState<{ updatedAt: string; ids: string[] }>({ updatedAt: "", ids: [] });
  const budgetStatus = useBackgroundFill(trip, budget.pending, fillCostEstimates, offline.costs);
  const extrasStatus = useBackgroundFill(trip, budget.extrasPending ? 1 : 0, fillTripExtras, offline.extras);
  const stopsStatus = useBackgroundFill(trip, budget.stopsPending ? 1 : 0, fillStopGuesses, offline.stops);
  const bookAheadStatus = useBackgroundFill(trip, bookAhead.pending ? 1 : 0, fillBookAheadAdvice, offline.bookAhead);

  const day = snapshot.days.find((d) => d.dayNumber === selectedDay) ?? snapshot.days[0];
  const weather = useTripWeather(trip.id, trip.weather, trip.status === "ready" && day !== undefined);
  // Once the assistant's change is saved and every price is read again, compare the estimate.
  const settled =
    cheaper !== null &&
    trip.updatedAt !== cheaper.updatedAt &&
    messages.length > cheaper.messages &&
    budget.pending === 0 &&
    !budget.extrasPending &&
    !budget.stopsPending &&
    ![budgetStatus, extrasStatus, stopsStatus].includes("loading");
  const mid = (m: Money) => (m.min + m.max) / 2;
  const savings = settled ? mid(cheaper.total) - mid(budget.total) : null;
  const issues = useMemo(() => hoursIssues(snapshot, places, t.trip.hours), [snapshot, places, t]);
  const issueDays = useMemo(
    () => new Set(snapshot.days.filter((d) => d.activities.some((a) => issues[a.id])).map((d) => d.dayNumber)),
    [snapshot, issues],
  );
  const stopNames = useMemo(
    () => Object.fromEntries(snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.title]))),
    [snapshot],
  );
  const stopBookings = useMemo(
    () => Object.fromEntries(budget.payments.items.filter((i) => i.kind === "stop").map((i) => [i.itemKey.slice(5), i])),
    [budget.payments.items],
  );

  // Number the stops that have a map location, in visit order. Shared by the list and the map.
  const { points, numbers } = useMemo(() => {
    const pts: MapPoint[] = [];
    const nums = new Map<string, number>();
    for (const activity of day?.activities ?? []) {
      const place = activity.placeId ? places[activity.placeId] : undefined;
      if (!place) continue;
      nums.set(activity.id, pts.length + 1);
      pts.push({ id: activity.id, number: pts.length + 1, title: activity.title, lat: place.lat, lng: place.lng });
    }
    return { points: pts, numbers: nums };
  }, [day, places]);

  const routes = useMemo(() => {
    const lines: MapRoute[] = [];
    for (const activity of day?.activities ?? []) {
      const leg = travel[activity.id];
      if (leg?.polyline && leg.options[0]) lines.push({ id: activity.id, polyline: leg.polyline, mode: leg.options[0].mode });
    }
    return lines;
  }, [day, travel]);

  if (!day || trip.status !== "ready") {
    return (
      <>
        {header}
        <GeneratePanel
          key={`${trip.status}-${trip.updatedAt}`}
          tripId={trip.id}
          name={trip.title || trip.destination}
          status={trip.status}
          statusMessage={statusMessage}
          updatedAt={trip.updatedAt}
        />
      </>
    );
  }

  const toggle = (which: Panel) => setPanel((current) => (current === which ? null : which));
  const bookingContext = {
    currency: budget.currency ?? homeCurrency,
    travelers: budget.travelers,
    nights: budget.nights,
    days: budget.byDay.length,
    people,
  };

  const center = trip.centerLat !== null && trip.centerLng !== null ? { lat: trip.centerLat, lng: trip.centerLng } : null;

  // What the page still works out after planning, for the checklist shown right after a new plan.
  const priceStates = [budgetStatus, extrasStatus, stopsStatus].map(fillState);
  const finishing: FinishingItem[] = [
    { key: "plan", state: "done" },
    { key: "map", state: "done" },
    { key: "travel", state: fillState(travelStatus) },
    { key: "hours", state: fillState(hoursStatus) },
    { key: "weather", state: weather.loading ? "loading" : weather.error ? "error" : "done" },
    {
      key: "prices",
      state: priceStates.includes("loading") ? "loading" : priceStates.includes("error") ? "error" : "done",
    },
    { key: "bookAhead", state: fillState(bookAheadStatus) },
  ];

  return (
    <div className="split-view">
      <section aria-label={w.itinerary} className="min-w-0 space-y-4">
        {header}
        <FinishingChecklist tripId={trip.id} name={trip.title || trip.destination} items={finishing} />

        {/* The trip at a glance: cost leads, weather and bookings beside it. Details open underneath. */}
        <div className="@container">
          <div className="grid gap-3 @lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <BudgetTile
              budget={budget}
              status={budgetStatus}
              extrasStatus={extrasStatus}
              stopsStatus={stopsStatus}
              spending={spending}
              savings={savings}
              onDismissSavings={() => setCheaper(null)}
              open={panel === "budget"}
              controls="budget-details"
              onToggle={() => toggle("budget")}
              onMakeCheaper={() => {
                setPanel("budget");
                setCheaperOpen(true);
              }}
            />
            <div className="grid gap-3 @sm:grid-cols-2 @lg:grid-cols-1 @lg:grid-rows-[auto_1fr]">
              <WeatherTile
                state={weather}
                open={panel === "weather"}
                controls="weather-details"
                onToggle={() => toggle("weather")}
              />
              <BookAheadTile
                rows={bookAhead.rows}
                status={bookAheadStatus}
                open={panel === "book"}
                controls="book-ahead-details"
                onToggle={() => toggle("book")}
              />
            </div>
          </div>
        </div>

        <DetailsPanel id="budget-details" title={w.budgetDetails} hidden={panel !== "budget"} onClose={() => setPanel(null)}>
          <BudgetDetails
            tripId={trip.id}
            budget={budget}
            status={budgetStatus}
            extrasStatus={extrasStatus}
            stopsStatus={stopsStatus}
            homeCurrency={homeCurrency}
            profileGaps={profileGaps}
            stopNames={stopNames}
            spending={spending}
            people={people}
            onAddSpending={(draft) => setSheet({ expense: null, draft: draft ?? {} })}
            onEditExpense={(expense) => setSheet({ expense, draft: {} })}
            onMakeCheaper={(text) => {
              setCheaper({ total: budget.total, updatedAt: trip.updatedAt, messages: messages.length });
              chatSend.current?.(text);
              document.getElementById("trip-chat")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }}
            cheaperOpen={cheaperOpen}
            onCheaperOpenChange={setCheaperOpen}
          />
        </DetailsPanel>

        {weather.weather && (
          <DetailsPanel id="weather-details" title={w.whatToWear} hidden={panel !== "weather"} onClose={() => setPanel(null)}>
            <WeatherDetails weather={weather.weather} />
          </DetailsPanel>
        )}

        <DetailsPanel id="book-ahead-details" title={w.bookAhead} hidden={panel !== "book"} onClose={() => setPanel(null)}>
          <BookAheadDetails
            tripId={trip.id}
            rows={bookAhead.rows}
            status={bookAheadStatus}
            bookings={Object.fromEntries(budget.payments.items.map((item) => [item.itemKey, item]))}
            context={bookingContext}
          />
        </DetailsPanel>

        <div id="itinerary" role="tablist" aria-label={w.days} className="segmented">
          {snapshot.days.map((d) => (
            <button
              key={d.dayNumber}
              type="button"
              role="tab"
              aria-selected={d.dayNumber === day.dayNumber}
              onClick={() => {
                setSelectedDay(d.dayNumber);
                setFocusId(null);
              }}
              className="segmented-item"
            >
              <span className="flex items-center gap-1 text-xs font-medium opacity-65">
                {fmt(w.day, { day: d.dayNumber })}
                {issueDays.has(d.dayNumber) && (
                  <span className="size-1.5 rounded-full bg-warning" title={w.clashTitle}>
                    <span className="sr-only">{w.clashSr}</span>
                  </span>
                )}
              </span>
              <span>{formatDay(d.date, locale)}</span>
            </button>
          ))}
        </div>

        <DayTimeline
          tripId={trip.id}
          day={day}
          places={places}
          numbers={numbers}
          travel={travel}
          travelStatus={travelStatus}
          hours={{
            issues,
            status: hoursStatus,
            sent: hoursFixSent.updatedAt === trip.updatedAt ? hoursFixSent.ids : [],
            onFix: (activity) => {
              const issue = issues[activity.id];
              const place = activity.placeId ? places[activity.placeId] : undefined;
              if (!issue || !chatSend.current?.(hoursFixMessage(day, activity, place, issue, t.trip.hours, locale))) return;
              setHoursFixSent((prev) => ({
                updatedAt: trip.updatedAt,
                ids: [...(prev.updatedAt === trip.updatedAt ? prev.ids : []), activity.id],
              }));
              document.getElementById("trip-chat")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            },
          }}
          noTransitData={noTransitData}
          stopGuesses={budget.stopGuesses}
          bookings={stopBookings}
          cashStops={budget.cash.stops}
          bookAhead={Object.fromEntries(
            bookAhead.rows
              .filter((r) => r.key.startsWith("stop:") && !r.dismissed && r.status !== "booked")
              .map((r) => [r.key.slice(5), r]),
          )}
          booking={bookingContext}
          onLogSpending={(activity) =>
            setSheet({
              expense: null,
              draft: {
                dayNumber: day.dayNumber,
                activityId: activity.id,
                label: activity.title,
                category: EXPENSE_CATEGORY_OF[activity.category],
              },
            })
          }
          dayCost={
            budget.currency
              ? {
                  currency: budget.currency,
                  perPerson: budget.byDay.find((d) => d.dayNumber === day.dayNumber)?.perPerson,
                  cash: budget.cash.byDay.find((d) => d.dayNumber === day.dayNumber)?.total,
                  spent: spending?.byDay.find((d) => d.dayNumber === day.dayNumber)?.spent,
                  limit: spending?.dayLimits[day.dayNumber],
                }
              : undefined
          }
          focusId={focusId}
          onFocus={setFocusId}
        />
      </section>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)]">
        <div id="trip-map" className="h-72 shrink-0 lg:h-[42%]">
          <DayMap
            points={points}
            routes={routes}
            center={center}
            focusId={focusId}
            onSelect={setFocusId}
            className="size-full"
          />
        </div>
        <ChatPanel
          tripId={trip.id}
          messages={messages}
          sendRef={chatSend}
          className="min-h-[26rem] flex-1 lg:min-h-0"
        />
      </aside>

      {budget.currency && (
        <button
          type="button"
          onClick={() => setSheet({ expense: null, draft: {} })}
          className="btn btn-primary fixed right-4 bottom-4 z-40 size-14 rounded-full p-0 shadow-lg lg:hidden"
          aria-label={w.addSpending}
        >
          <Plus className="size-6" aria-hidden />
        </button>
      )}
      {sheet && budget.currency && (
        <ExpenseSheet onClose={() => setSheet(null)}>
          <ExpenseForm
            key={sheet.expense?.id ?? JSON.stringify(sheet.draft)}
            tripId={trip.id}
            people={people}
            days={snapshot.days.map((d) => ({ dayNumber: d.dayNumber, date: d.date }))}
            stops={snapshot.days.flatMap((d) => d.activities.map((a) => ({ id: a.id, title: a.title, dayNumber: d.dayNumber })))}
            currency={budget.currency}
            expense={sheet.expense}
            draft={sheet.draft}
            onDone={() => setSheet(null)}
          />
        </ExpenseSheet>
      )}
    </div>
  );
}

/** A tile's full details, opened under the overview. Kept mounted so half-filled forms survive closing it. */
function DetailsPanel({
  id,
  title,
  hidden,
  onClose,
  children,
}: {
  id: string;
  title: string;
  hidden: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <section id={id} hidden={hidden} aria-label={title} className="card">
      <div className="flex items-center gap-3 px-4 pt-3 sm:px-5">
        <h2 className="section-title min-w-0 flex-1">{title}</h2>
        <button type="button" className="btn btn-ghost btn-sm btn-icon -mr-1.5" onClick={onClose}>
          <X className="size-4" aria-hidden />
          <span className="sr-only">{fmt(t.trip.workspace.close, { title })}</span>
        </button>
      </div>
      <div className="px-4 pt-2 pb-4 sm:px-5">{children}</div>
    </section>
  );
}
