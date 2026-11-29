"use client";

import { AdvancedMarker, APIProvider, Map as GoogleMap, useMap } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";
import { useEffect } from "react";

const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
// Google's demo map ID works for development; create your own for real use.
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";

export type MapPoint = { id: string; number: number; title: string; lat: number; lng: number };

type Props = {
  points: MapPoint[];
  center: { lat: number; lng: number } | null;
  focusId: string | null;
  onSelect: (id: string) => void;
  className?: string;
};

export function DayMap({ points, center, focusId, onSelect, className = "" }: Props) {
  if (!MAPS_KEY) {
    return (
      <div
        className={`panel-muted flex flex-col items-center justify-center gap-2 border border-dashed p-6 text-center text-sm text-fg-muted ${className}`}
      >
        <MapPin className="size-5 text-fg-subtle" aria-hidden />
        Add NEXT_PUBLIC_GOOGLE_MAPS_KEY to .env.local to see the map.
      </div>
    );
  }

  const initial = center ?? points[0] ?? { lat: 20, lng: 0 };

  return (
    <div className={`card overflow-hidden rounded-xl ${className}`}>
      <APIProvider apiKey={MAPS_KEY}>
        <GoogleMap
          mapId={MAP_ID}
          colorScheme="FOLLOW_SYSTEM"
          defaultCenter={initial}
          defaultZoom={center || points.length ? 13 : 2}
          gestureHandling="cooperative"
          disableDefaultUI
          zoomControl
          clickableIcons={false}
          className="size-full"
        >
          {points.map((point) => {
            const active = point.id === focusId;
            return (
              <AdvancedMarker
                key={point.id}
                position={point}
                title={point.title}
                zIndex={active ? 10 : 1}
                onClick={() => onSelect(point.id)}
              >
                <span
                  className={`flex size-7 items-center justify-center rounded-full border-2 border-surface text-xs font-semibold shadow-md transition-transform tabular-nums ${
                    active ? "scale-125 bg-accent text-accent-fg" : "bg-fg text-surface"
                  }`}
                >
                  {point.number}
                </span>
              </AdvancedMarker>
            );
          })}
        </GoogleMap>
        <FitToPoints points={points} />
      </APIProvider>
    </div>
  );
}

/** Frames the day's stops whenever the set of points changes. */
function FitToPoints({ points }: { points: MapPoint[] }) {
  const map = useMap();

  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const point of points) bounds.extend(point);
    map.fitBounds(bounds, 48);
  }, [map, points]);

  return null;
}
