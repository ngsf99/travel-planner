import "server-only";

import { placesConfigured, placeTimeZone } from "@/lib/places/google";
import type { ItinerarySnapshot, PlaceInfo } from "@/lib/trips/types";

import { mainZone } from "./ics";

/**
 * The trip's time zone. New places carry it from Text Search; for trips whose places were cached
 * before that, one Place Details call (time zone only) on the first place, saved for next time.
 * Null when nothing is known (calendars then show the times in their own zone).
 */
export async function tripTimeZone(
  snapshot: ItinerarySnapshot,
  places: Record<string, PlaceInfo>,
): Promise<string | null> {
  const zone = mainZone(snapshot, places);
  if (zone || !placesConfigured()) return zone;
  const first = snapshot.days.flatMap((d) => d.activities).find((a) => a.placeId && places[a.placeId])?.placeId;
  return first ? placeTimeZone(first) : null;
}

/** An .ics download named after the trip (ASCII fallback plus the UTF-8 name). */
export function icsResponse(ics: string, title: string, extraHeaders: Record<string, string> = {}): Response {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trip";
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}.ics"; filename*=UTF-8''${encodeURIComponent(title)}.ics`,
      "Cache-Control": "private, no-store",
      ...extraHeaders,
    },
  });
}
