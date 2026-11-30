import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { places } from "@/db/schema";
import type { LatLng } from "@/lib/geo";
import type { PlaceInfo } from "@/lib/trips/types";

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
  regularOpeningHours?: { weekdayDescriptions?: string[] };
};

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
        fetchedAt: sql`excluded.fetched_at`,
      },
    });
}

const PHOTO_NAME = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

/** Short-lived public URL for a Places photo, so the server key never reaches the browser. */
export async function photoUri(name: string, maxWidthPx: number): Promise<string | null> {
  const key = serverKey();
  if (!key || !PHOTO_NAME.test(name)) return null;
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
