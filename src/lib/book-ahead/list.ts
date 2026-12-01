// Pure: turns the stored book-ahead advice into dated rows for the card. No I/O.

import { addDays } from "@/lib/dates";
import type { BookAheadRow, ExtraLine, ItinerarySnapshot, PlaceInfo, TripBookAhead } from "@/lib/trips/types";

import { bookingLinks } from "./links";

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export function bookAheadRows(input: {
  bookAhead: TripBookAhead | null;
  snapshot: ItinerarySnapshot;
  places: Record<string, PlaceInfo>;
  extras: ExtraLine[];
  /** Keys of everything booked ("stop:…", "cost:…"). */
  booked: Set<string>;
  destination: string;
  today: string;
}): BookAheadRow[] {
  const { snapshot } = input;
  const firstDate = snapshot.days[0]?.date;
  if (!firstDate) return [];
  const dismissed = new Set(input.bookAhead?.dismissed ?? []);
  const stops = new Map(
    snapshot.days.flatMap((day) => day.activities.map((a) => [a.id, { day, activity: a }] as const)),
  );

  const rows: BookAheadRow[] = [];
  for (const item of input.bookAhead?.items ?? []) {
    let title: string;
    let dayNumber: number | null = null;
    let date = firstDate;
    let googleMapsUri: string | null = null;
    if (item.key.startsWith("stop:")) {
      const found = stops.get(item.key.slice(5));
      if (!found) continue; // the stop has left the plan
      title = found.activity.title;
      dayNumber = found.day.dayNumber;
      date = found.day.date;
      googleMapsUri = found.activity.placeId ? (input.places[found.activity.placeId]?.googleMapsUri ?? null) : null;
    } else {
      const line = input.extras.find((l) => `cost:${l.id}` === item.key);
      if (!line || line.off) continue;
      title = line.label;
    }

    const bookBy = addDays(date, -Math.max(0, item.leadDays));
    const opensOn = item.opensDaysBefore ? addDays(date, -item.opensDaysBefore) : null;
    const untilBookBy = daysBetween(input.today, bookBy);
    const untilOpen = opensOn ? daysBetween(input.today, opensOn) : null;
    const status: BookAheadRow["status"] = input.booked.has(item.key)
      ? "booked"
      : untilBookBy < 0 && (untilOpen === null || untilOpen < 0)
        ? "late"
        : untilBookBy <= 7 || (untilOpen !== null && untilOpen >= 0 && untilOpen <= 3)
          ? "soon"
          : "ok";

    rows.push({
      ...item,
      title,
      dayNumber,
      date,
      bookBy,
      opensOn,
      status,
      dismissed: dismissed.has(item.key),
      links: bookingLinks({ item, title, destination: input.destination, googleMapsUri }),
    });
  }

  // Still to do first (soonest deadline first), then booked, then dismissed.
  const rank = (row: BookAheadRow) => (row.dismissed ? 2 : row.status === "booked" ? 1 : 0);
  return rows.sort((a, b) => rank(a) - rank(b) || a.bookBy.localeCompare(b.bookBy));
}
