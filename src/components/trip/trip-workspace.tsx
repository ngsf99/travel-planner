"use client";

import { useMemo, useState } from "react";

import { formatDay } from "@/lib/dates";
import type { ChatMessageView, ItinerarySnapshot, PlaceInfo, TripMeta } from "@/lib/trips/types";

import { ChatPanel } from "./chat-panel";
import { DayMap, type MapPoint } from "./day-map";
import { DayTimeline } from "./day-timeline";
import { GeneratePanel } from "./generate-panel";
import { WeatherCard } from "./weather-card";

type Props = {
  trip: TripMeta;
  statusMessage: string | null;
  snapshot: ItinerarySnapshot;
  places: Record<string, PlaceInfo>;
  messages: ChatMessageView[];
};

export function TripWorkspace({ trip, statusMessage, snapshot, places, messages }: Props) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [focusId, setFocusId] = useState<string | null>(null);

  const day = snapshot.days.find((d) => d.dayNumber === selectedDay) ?? snapshot.days[0];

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

        <DayTimeline day={day} places={places} numbers={numbers} focusId={focusId} onFocus={setFocusId} />
      </section>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)]">
        <DayMap
          points={points}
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
