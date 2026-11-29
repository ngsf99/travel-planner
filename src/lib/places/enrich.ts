import "server-only";

import type { ItinerarySnapshot } from "@/lib/trips/types";

import { type LatLng, placesConfigured, searchPlace, upsertPlaces } from "./google";

const CONCURRENCY = 4;

/**
 * Resolves every activity that has a place_query but no place yet to a real Google place.
 * Our code does this, not the model, so pins land on real venues.
 * Returns a new snapshot; activities that don't resolve keep placeId = null.
 */
export async function enrichSnapshot(
  snapshot: ItinerarySnapshot,
  bias: LatLng | null,
): Promise<{ snapshot: ItinerarySnapshot; resolved: number; missed: number }> {
  if (!placesConfigured()) return { snapshot, resolved: 0, missed: 0 };

  const next = structuredClone(snapshot);
  const pending = next.days.flatMap((d) => d.activities).filter((a) => a.placeQuery && !a.placeId);
  const queries = [...new Set(pending.map((a) => a.placeQuery as string))];

  const results = new Map<string, Awaited<ReturnType<typeof searchPlace>>>();
  let cursor = 0;
  async function worker() {
    while (cursor < queries.length) {
      const query = queries[cursor++];
      results.set(query, await searchPlace(query, bias));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queries.length) }, worker));

  const found = [...results.values()].filter((p) => p !== null);
  await upsertPlaces(found);

  let resolved = 0;
  for (const activity of pending) {
    const place = results.get(activity.placeQuery as string);
    if (place) {
      activity.placeId = place.id;
      resolved++;
    }
  }
  return { snapshot: next, resolved, missed: pending.length - resolved };
}
