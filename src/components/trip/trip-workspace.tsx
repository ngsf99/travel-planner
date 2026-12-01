"use client";

import { useMemo, useState } from "react";

import { formatDay } from "@/lib/dates";
import { fillCostEstimates, fillStopGuesses, fillTravelTimes, fillTripExtras } from "@/lib/trips/actions";
import type {
  BudgetSummary,
  ChatMessageView,
  ItinerarySnapshot,
  PlaceInfo,
  TravelLeg,
  TripMeta,
} from "@/lib/trips/types";

import { BudgetCard } from "./budget-card";

import { ChatPanel } from "./chat-panel";
import { DayMap, type MapPoint, type MapRoute } from "./day-map";
import { DayTimeline } from "./day-timeline";
import { GeneratePanel } from "./generate-panel";
import { useBackgroundFill } from "./use-background-fill";
import { WeatherCard } from "./weather-card";

type Props = {
  trip: TripMeta;
  statusMessage: string | null;
  snapshot: ItinerarySnapshot;
  places: Record<string, PlaceInfo>;
  messages: ChatMessageView[];
  travel: Record<string, TravelLeg>;
  travelMissing: number;
  noTransitData: boolean;
  budget: BudgetSummary;
  homeCurrency: string;
  profileGaps: { homeAirport: boolean; passport: boolean; cardFee: boolean };
};

const TRAVEL_OFFLINE = "Couldn't get travel times. Check your connection and reload.";
const COSTS_OFFLINE = "Couldn't read the costs in your plan. Check your connection and reload.";
const STOPS_OFFLINE = "Couldn't estimate the missing prices. Check your connection and reload.";
const EXTRAS_OFFLINE = "Couldn't estimate getting there, the stay and daily costs. Check your connection and reload.";

export function TripWorkspace({
  trip,
  statusMessage,
  snapshot,
  places,
  messages,
  travel,
  travelMissing,
  noTransitData,
  budget,
  homeCurrency,
  profileGaps,
}: Props) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [focusId, setFocusId] = useState<string | null>(null);
  const travelStatus = useBackgroundFill(trip, travelMissing, fillTravelTimes, TRAVEL_OFFLINE);
  const budgetStatus = useBackgroundFill(trip, budget.pending, fillCostEstimates, COSTS_OFFLINE);
  const extrasStatus = useBackgroundFill(trip, budget.extrasPending ? 1 : 0, fillTripExtras, EXTRAS_OFFLINE);
  const stopsStatus = useBackgroundFill(trip, budget.stopsPending ? 1 : 0, fillStopGuesses, STOPS_OFFLINE);

  const day = snapshot.days.find((d) => d.dayNumber === selectedDay) ?? snapshot.days[0];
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
      <GeneratePanel
        key={`${trip.status}-${trip.updatedAt}`}
        tripId={trip.id}
        status={trip.status}
        statusMessage={statusMessage}
        updatedAt={trip.updatedAt}
      />
    );
  }

  const center = trip.centerLat !== null && trip.centerLng !== null ? { lat: trip.centerLat, lng: trip.centerLng } : null;

  return (
    <div className="split-view mt-6">
      <section aria-label="Itinerary" className="min-w-0 space-y-4">
        <WeatherCard tripId={trip.id} initial={trip.weather} />
        <BudgetCard
          tripId={trip.id}
          budget={budget}
          status={budgetStatus}
          extrasStatus={extrasStatus}
          stopsStatus={stopsStatus}
          homeCurrency={homeCurrency}
          profileGaps={profileGaps}
          stopNames={stopNames}
        />

        <div role="tablist" aria-label="Days" className="segmented">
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
              <span className="text-xs font-medium opacity-65">Day {d.dayNumber}</span>
              <span>{formatDay(d.date)}</span>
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
          noTransitData={noTransitData}
          stopGuesses={budget.stopGuesses}
          bookings={stopBookings}
          cashStops={budget.cash.stops}
          booking={{ currency: budget.currency ?? homeCurrency, travelers: budget.travelers, nights: budget.nights, days: budget.byDay.length }}
          dayCost={
            budget.currency
              ? {
                  currency: budget.currency,
                  perPerson: budget.byDay.find((d) => d.dayNumber === day.dayNumber)?.perPerson,
                  cash: budget.cash.byDay.find((d) => d.dayNumber === day.dayNumber)?.total,
                }
              : undefined
          }
          focusId={focusId}
          onFocus={setFocusId}
        />
      </section>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)]">
        <DayMap
          points={points}
          routes={routes}
          center={center}
          focusId={focusId}
          onSelect={setFocusId}
          className="h-72 shrink-0 lg:h-[42%]"
        />
        <ChatPanel tripId={trip.id} messages={messages} className="min-h-[26rem] flex-1 lg:min-h-0" />
      </aside>
    </div>
  );
}
