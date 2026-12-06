// Opening-hours check: flags stops planned while their place is closed. Pure, no I/O, client-safe.
// Uses Google's regular weekly hours only, so public holidays and seasonal closures aren't covered.

import { formatDay, normalizeTime } from "@/lib/dates";
import type { ActivityCategory, ItinerarySnapshot, OpeningPeriod, PlaceInfo, SnapshotActivity, SnapshotDay } from "@/lib/trips/types";

export type HoursIssue = {
  /** danger: closed for the whole visit. warning: closed for part of it. */
  severity: "danger" | "warning";
  /** "Closed on Mondays", "Closes at 17:00 but planned 16:30–18:00". */
  message: string;
  /** For the badge: "Closed that day", "Closes 17:00". */
  short: string;
};

/** Travel and hotel stops follow their own timetable or check-in, so they aren't checked. */
const SKIPPED: ActivityCategory[] = ["transport", "lodging"];

const DAY = 24 * 60;
const WEEK = 7 * DAY;
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

type Span = { start: number; end: number };

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function clock(weekMinutes: number): string {
  const m = ((weekMinutes % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Opening times as minutes from Sunday 00:00, merged where one runs into the next, and repeated a
 * week before and after so a Saturday-night opening covers early Sunday. Null when always open.
 */
function weekSpans(periods: OpeningPeriod[]): Span[] | null {
  if (periods.some((p) => p.close === null)) return null;
  const at = (t: { day: number; hour: number; minute: number }) => t.day * DAY + t.hour * 60 + t.minute;
  const base = periods.map((p) => {
    const start = at(p.open);
    let end = at(p.close!);
    if (end <= start) end += WEEK;
    return { start, end };
  });
  const all = [-WEEK, 0, WEEK].flatMap((shift) => base.map((s) => ({ start: s.start + shift, end: s.end + shift })));
  all.sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const span of all) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

/** The problem with visiting a place at these times on this date, or null if it's open throughout. */
export function checkVisit(
  periods: OpeningPeriod[],
  date: string,
  startTime: string,
  endTime: string | null,
): HoursIssue | null {
  if (periods.length === 0) return null;
  const spans = weekSpans(periods);
  if (!spans) return null;

  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const dayStart = weekday * DAY;
  const s = dayStart + toMinutes(startTime);
  let e = endTime ? dayStart + toMinutes(endTime) : null;
  if (e !== null && e <= s) e += DAY; // ends after midnight
  const planned = endTime ? `${startTime}–${endTime}` : `from ${startTime}`;

  const current = spans.find((span) => span.start <= s && s < span.end);
  if (current) {
    if (e === null || e <= current.end) return null;
    return {
      severity: "warning",
      message: `Closes at ${clock(current.end)} but planned ${planned}`,
      short: `Closes ${clock(current.end)}`,
    };
  }

  // Closed at the start time. An opening that started the evening before doesn't count as this day's.
  if (!periods.some((p) => p.open.day === weekday)) {
    return { severity: "danger", message: `Closed on ${WEEKDAYS[weekday]}`, short: "Closed that day" };
  }
  const today = spans.filter((span) => span.start >= dayStart && span.start < dayStart + DAY);
  const later = today.find((span) => span.start > s);
  const earlier = today.findLast((span) => span.end <= s);
  // Open for part of the visit: worth a warning (arrive later), not a red flag.
  const severity = later && e !== null && e > later.start ? "warning" : "danger";
  if (later && earlier) {
    return {
      severity,
      message: `Closed ${clock(earlier.end)}–${clock(later.start)} but planned ${planned}`,
      short: `Reopens ${clock(later.start)}`,
    };
  }
  if (later) {
    return {
      severity,
      message: `Opens at ${clock(later.start)} but planned ${planned}`,
      short: `Opens ${clock(later.start)}`,
    };
  }
  const close = earlier ?? today.at(-1);
  return {
    severity: "danger",
    message: close ? `Closes at ${clock(close.end)} but planned ${planned}` : `Closed at ${startTime}`,
    short: close ? `Closes ${clock(close.end)}` : "Closed then",
  };
}

/** Every stop planned while its place is closed, by activity id. */
export function hoursIssues(
  snapshot: ItinerarySnapshot,
  places: Record<string, PlaceInfo>,
): Record<string, HoursIssue> {
  const issues: Record<string, HoursIssue> = {};
  for (const day of snapshot.days) {
    for (const activity of day.activities) {
      if (SKIPPED.includes(activity.category) || !activity.placeId) continue;
      const periods = places[activity.placeId]?.openingPeriods;
      const start = normalizeTime(activity.startTime);
      if (!periods || !start) continue;
      const issue = checkVisit(periods, day.date, start, normalizeTime(activity.endTime));
      if (issue) issues[activity.id] = issue;
    }
  }
  return issues;
}

/** The plan's places whose hours haven't been fetched yet (cached before hours were kept). */
export function hoursMissing(snapshot: ItinerarySnapshot, places: Record<string, PlaceInfo>): string[] {
  const ids = new Set<string>();
  for (const activity of snapshot.days.flatMap((d) => d.activities)) {
    if (SKIPPED.includes(activity.category) || !activity.placeId) continue;
    const place = places[activity.placeId];
    if (place && place.openingPeriods === null) ids.add(place.id);
  }
  return [...ids];
}

/** The chat message the "Fix" button sends: what clashes, the place's hours, and what to do. */
export function hoursFixMessage(
  day: SnapshotDay,
  activity: SnapshotActivity,
  place: PlaceInfo | undefined,
  issue: HoursIssue,
): string {
  const when = activity.endTime ? `${activity.startTime}–${activity.endTime}` : `from ${activity.startTime}`;
  const hours = place?.openingHours.length ? ` Its regular hours: ${place.openingHours.join("; ")}.` : "";
  return (
    `Opening hours clash: "${activity.title}" on Day ${day.dayNumber} (${formatDay(day.date)}) is planned ${when}. ` +
    `${issue.message}.${hours} Please fix it: move it to a time or day when it's open, or swap it for something ` +
    `similar nearby, and keep the rest of the plan working.`
  );
}
