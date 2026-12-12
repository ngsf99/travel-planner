import "server-only";

import { createHash } from "node:crypto";

import { eq, sql } from "drizzle-orm";

import type { Locale } from "@/i18n/config";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { adviseBookAhead } from "@/lib/ai/book-ahead";
import type { BookAheadItem, ItinerarySnapshot, PlaceInfo, TripBookAhead, TripBrief, TripExtras } from "@/lib/trips/types";

import { hotpepperArea } from "./links";

/** Bump when the prompt or its output changes, so saved advice is redone. */
const VERSION = 2;
/** Trip costs worth booking ahead. */
const COST_IDS = ["stay", "getting_there", "transfers"] as const;

type TripForBookAhead = {
  language: Locale;
  id: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: string | null;
  brief: TripBrief;
  extraCosts: TripExtras | null;
  bookAhead: TripBookAhead | null;
};

/** What the advice depends on: the dates, the group and the stops (not their prices). */
export function bookAheadKey(trip: TripForBookAhead, snapshot: ItinerarySnapshot): string {
  return createHash("sha1")
    .update(
      JSON.stringify([
        VERSION,
        trip.destination,
        trip.startDate,
        trip.endDate,
        trip.travelers,
        snapshot.days.map((d) => [d.dayNumber, d.activities.map((a) => [a.id, a.title, a.category, a.placeId])]),
      ]),
    )
    .digest("base64url")
    .slice(0, 16);
}

/** Merges these fields into trips.book_ahead in one statement, keeping the others (like dismissals). */
export async function saveBookAhead(tripId: string, patch: TripBookAhead): Promise<void> {
  await db
    .update(trips)
    .set({ bookAhead: sql`coalesce(${trips.bookAhead}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
    .where(eq(trips.id, tripId));
}

const clamp = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0);

/** Asks Claude what to book ahead and saves the answer. */
export async function fillBookAhead(input: {
  trip: TripForBookAhead;
  snapshot: ItinerarySnapshot;
  placesById: Record<string, PlaceInfo>;
  today: string;
}): Promise<void> {
  const { trip, snapshot } = input;
  const idToKey = new Map<string, string>();
  const stops = snapshot.days.flatMap((day) =>
    day.activities.map((a, i) => {
      const id = `s${day.dayNumber}-${i + 1}`;
      idToKey.set(id, `stop:${a.id}`);
      const place = a.placeId ? input.placesById[a.placeId] : undefined;
      return {
        id,
        day: day.dayNumber,
        date: day.date,
        time: a.startTime,
        category: a.category,
        title: a.title,
        place: place ? [place.name, place.address].filter(Boolean).join(", ") : null,
      };
    }),
  );
  const costs = (trip.extraCosts?.estimates ?? [])
    .filter((e) => (COST_IDS as readonly string[]).includes(e.id))
    .map((e) => {
      idToKey.set(e.id, `cost:${e.id}`);
      return { id: e.id, label: e.label, note: e.note };
    });

  const out = await adviseBookAhead({
    trip: {
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      travelers: trip.travelers,
      budget: trip.budget,
      brief: trip.brief,
      language: trip.language,
    },
    today: input.today,
    stops,
    costs,
  });

  const items: BookAheadItem[] = [];
  const seen = new Set<string>();
  for (const answer of out.items) {
    const key = idToKey.get(answer.id);
    if (!key || seen.has(key) || answer.need === "walk_in") continue;
    seen.add(key);
    const opens = clamp(answer.opens_days_before, 400);
    items.push({
      key,
      need: answer.need,
      leadDays: clamp(Math.max(answer.lead_days, opens), 400),
      opensDaysBefore: opens > 0 ? opens : null,
      opensAt: opens > 0 ? answer.opens_at.trim().slice(0, 40) : "",
      how: answer.how.trim().slice(0, 160),
      reason: answer.reason.trim().slice(0, 160),
      localName: answer.local_name.trim().slice(0, 80),
      sites: [...new Set(answer.sites)].filter((s) => s === "tabelog" || s === "hotpepper"),
      prefecture: hotpepperArea(answer.prefecture) ? answer.prefecture.trim() : "",
    });
  }
  await saveBookAhead(trip.id, { key: bookAheadKey(trip, snapshot), items });
}
