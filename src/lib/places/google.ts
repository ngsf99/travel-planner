import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { places } from "@/db/schema";
import type { LatLng } from "@/lib/geo";
import type { OpeningPeriod, PlaceInfo, WeekTime } from "@/lib/trips/types";
import { recordUsage } from "@/lib/usage/track";

/** Google allows caching place IDs indefinitely; refresh other details after this. */
export const PLACE_TTL_DAYS = 30;

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.photos",
  "places.googleMapsUri",
  "places.rating",
  "places.regularOpeningHours",
  "places.timeZone",
].join(",");

// Re-exported so existing imports from the Places client keep working.
export type { LatLng };

type ApiPlace = {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  photos?: { name: string }[];
  googleMapsUri?: string;
  rating?: number;
  regularOpeningHours?: ApiHours;
  timeZone?: { id?: string };
};

type ApiTime = { day?: number; hour?: number; minute?: number };
type ApiHours = { weekdayDescriptions?: string[]; periods?: { open?: ApiTime; close?: ApiTime }[] };

function weekTime(t: ApiTime): WeekTime {
  return { day: t.day ?? 0, hour: t.hour ?? 0, minute: t.minute ?? 0 };
}

/** Google's periods as numbers. Empty when the place lists no hours (parks, viewpoints). */
function toPeriods(hours: ApiHours | undefined): OpeningPeriod[] {
  return (hours?.periods ?? [])
    .filter((p) => p.open)
    .map((p) => ({ open: weekTime(p.open as ApiTime), close: p.close ? weekTime(p.close) : null }));
}

function serverKey(): string | null {
  return process.env.GOOGLE_MAPS_SERVER_KEY || null;
}

export function placesConfigured(): boolean {
  return serverKey() !== null;
}

/** Top Text Search (New) match for a query, or null. Never throws. */
export async function searchPlace(query: string, bias?: LatLng | null): Promise<PlaceInfo | null> {
  const key = serverKey();
  if (!key) return null;

  await recordUsage("places.search");
  try {
    const response = await fetch(SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: query,
        pageSize: 1,
        ...(bias && {
          locationBias: {
            circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 40000 },
          },
        }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(`[places] search failed (${response.status}) for "${query}": ${await response.text()}`);
      return null;
    }
    const data = (await response.json()) as { places?: ApiPlace[] };
    const place = data.places?.[0];
    if (!place?.location) return null;
    return {
      id: place.id,
      name: place.displayName?.text ?? query,
      address: place.formattedAddress ?? null,
      lat: place.location.latitude,
      lng: place.location.longitude,
      photoName: place.photos?.[0]?.name ?? null,
      googleMapsUri: place.googleMapsUri ?? null,
      rating: place.rating ?? null,
      openingHours: place.regularOpeningHours?.weekdayDescriptions ?? [],
      openingPeriods: toPeriods(place.regularOpeningHours),
      timeZone: place.timeZone?.id ?? null,
    };
  } catch (error) {
    console.warn(`[places] search error for "${query}":`, error);
    return null;
  }
}

export async function upsertPlaces(list: PlaceInfo[]): Promise<void> {
  if (list.length === 0) return;
  const unique = [...new Map(list.map((p) => [p.id, p])).values()];
  await db
    .insert(places)
    .values(unique.map((p) => ({ ...p, fetchedAt: new Date() })))
    .onConflictDoUpdate({
      target: places.id,
      set: {
        name: sql`excluded.name`,
        address: sql`excluded.address`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
        photoName: sql`excluded.photo_name`,
        googleMapsUri: sql`excluded.google_maps_uri`,
        rating: sql`excluded.rating`,
        openingHours: sql`excluded.opening_hours`,
        openingPeriods: sql`excluded.opening_periods`,
        timeZone: sql`coalesce(excluded.time_zone, ${places.timeZone})`,
        fetchedAt: sql`excluded.fetched_at`,
      },
    });
}

/**
 * Regular opening hours for a known place (Place Details (New), hours only), or null on failure.
 * Only for places cached before the periods were kept: new searches already include them.
 */
export async function placeHours(id: string): Promise<{ lines: string[]; periods: OpeningPeriod[] } | null> {
  const key = serverKey();
  if (!key || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  await recordUsage("places.details");
  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${id}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "regularOpeningHours" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(`[places] hours failed (${response.status}) for ${id}: ${await response.text()}`);
      return null;
    }
    const data = (await response.json()) as { regularOpeningHours?: ApiHours };
    return { lines: data.regularOpeningHours?.weekdayDescriptions ?? [], periods: toPeriods(data.regularOpeningHours) };
  } catch (error) {
    console.warn(`[places] hours error for ${id}:`, error);
    return null;
  }
}

/** Saves fetched hours on cached places. */
export async function saveHours(id: string, hours: { lines: string[]; periods: OpeningPeriod[] }): Promise<void> {
  await db
    .update(places)
    .set({ openingHours: hours.lines, openingPeriods: hours.periods, fetchedAt: new Date() })
    .where(eq(places.id, id));
}

/**
 * A known place's IANA time zone (Place Details (New), time zone only), or null on failure.
 * Only for places cached before time zones were kept: new searches already include it.
 */
export async function placeTimeZone(id: string): Promise<string | null> {
  const key = serverKey();
  if (!key || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  await recordUsage("places.details");
  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${id}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "timeZone" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(`[places] time zone failed (${response.status}) for ${id}: ${await response.text()}`);
      return null;
    }
    const data = (await response.json()) as { timeZone?: { id?: string } };
    const zone = data.timeZone?.id ?? null;
    if (zone) await db.update(places).set({ timeZone: zone }).where(eq(places.id, id));
    return zone;
  } catch (error) {
    console.warn(`[places] time zone error for ${id}:`, error);
    return null;
  }
}

const PHOTO_NAME = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

/** Short-lived public URL for a Places photo, so the server key never reaches the browser. */
export async function photoUri(name: string, maxWidthPx: number): Promise<string | null> {
  const key = serverKey();
  if (!key || !PHOTO_NAME.test(name)) return null;
  await recordUsage("places.photo");
  const url = new URL(`https://places.googleapis.com/v1/${name}/media`);
  url.searchParams.set("maxWidthPx", String(maxWidthPx));
  url.searchParams.set("skipHttpRedirect", "true");
  try {
    const response = await fetch(url, {
      headers: { "X-Goog-Api-Key": key },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { photoUri?: string };
    return data.photoUri ?? null;
  } catch {
    return null;
  }
}
