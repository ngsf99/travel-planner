// Opening-hours check: flags stops planned while their place is closed. Pure, no I/O, client-safe.
// Uses Google's regular weekly hours only, so public holidays and seasonal closures aren't covered.

import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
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

/** The page's words for the messages (`t.trip.hours`); the check runs in the browser. */
type Words = Dictionary["trip"]["hours"];

/**
 * A place's week as lines, Monday first. English uses Google's own lines; other languages build them
 * from the periods ("月曜日：11:00～14:00、17:00～22:00"), since Google's text is saved in English.
 */
export function weekHours(place: PlaceInfo, w: Words, locale: Locale): string[] {
  const periods = place.openingPeriods;
  if (locale === "en" || !periods?.length) return place.openingHours;
  const always = periods.some((p) => p.close === null);
  const at = (t: { hour: number; minute: number }) => t.hour * 60 + t.minute;
  return [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const opens = periods.filter((p) => p.open.day === day).toSorted((a, b) => at(a.open) - at(b.open));
    const hours = always
      ? w.openAllDay
      : opens.length === 0
        ? w.closedAllDay
        : opens
            .map((p) => fmt(w.range, { start: clock(at(p.open)), end: clock(at(p.close!)) }))
            .join(locale === "ja" ? "、" : ", ");
    return fmt(w.dayHours, { day: w.weekdays[day], hours });
  });
}

/** The problem with visiting a place at these times on this date, or null if it's open throughout. */
export function checkVisit(
  periods: OpeningPeriod[],
  date: string,
  startTime: string,
  endTime: string | null,
  w: Words,
): HoursIssue | null {
  if (periods.length === 0) return null;
  const spans = weekSpans(periods);
  if (!spans) return null;

  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const dayStart = weekday * DAY;
  const s = dayStart + toMinutes(startTime);
  let e = endTime ? dayStart + toMinutes(endTime) : null;
  if (e !== null && e <= s) e += DAY; // ends after midnight
  const planned = endTime ? fmt(w.range, { start: startTime, end: endTime }) : fmt(w.from, { start: startTime });

  const current = spans.find((span) => span.start <= s && s < span.end);
  if (current) {
    if (e === null || e <= current.end) return null;
    return {
      severity: "warning",
      message: fmt(w.closesAt, { time: clock(current.end), planned }),
      short: fmt(w.closesShort, { time: clock(current.end) }),
    };
  }

  // Closed at the start time. An opening that started the evening before doesn't count as this day's.
  if (!periods.some((p) => p.open.day === weekday)) {
    return { severity: "danger", message: fmt(w.closedOn, { day: w.weekdays[weekday] }), short: w.closedThatDay };
  }
  const today = spans.filter((span) => span.start >= dayStart && span.start < dayStart + DAY);
  const later = today.find((span) => span.start > s);
  const earlier = today.findLast((span) => span.end <= s);
  // Open for part of the visit: worth a warning (arrive later), not a red flag.
  const severity = later && e !== null && e > later.start ? "warning" : "danger";
  if (later && earlier) {
    return {
      severity,
      message: fmt(w.closedBetween, { from: clock(earlier.end), to: clock(later.start), planned }),
      short: fmt(w.reopensShort, { time: clock(later.start) }),
    };
  }
  if (later) {
    return {
      severity,
      message: fmt(w.opensAt, { time: clock(later.start), planned }),
      short: fmt(w.opensShort, { time: clock(later.start) }),
    };
  }
  const close = earlier ?? today.at(-1);
  return {
    severity: "danger",
    message: close ? fmt(w.closesAt, { time: clock(close.end), planned }) : fmt(w.closedAt, { time: startTime }),
    short: close ? fmt(w.closesShort, { time: clock(close.end) }) : w.closedThen,
  };
}

/** Every stop planned while its place is closed, by activity id. */
export function hoursIssues(
  snapshot: ItinerarySnapshot,
  places: Record<string, PlaceInfo>,
  w: Words,
): Record<string, HoursIssue> {
  const issues: Record<string, HoursIssue> = {};
  for (const day of snapshot.days) {
    for (const activity of day.activities) {
      if (SKIPPED.includes(activity.category) || !activity.placeId) continue;
      const periods = places[activity.placeId]?.openingPeriods;
      const start = normalizeTime(activity.startTime);
      if (!periods || !start) continue;
      const issue = checkVisit(periods, day.date, start, normalizeTime(activity.endTime), w);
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

/**
 * The chat message the "Fix" button sends: what clashes, the place's hours, and what to do. In the
 * page's language, since it shows in the chat as the traveler's own message.
 */
export function hoursFixMessage(
  day: SnapshotDay,
  activity: SnapshotActivity,
  place: PlaceInfo | undefined,
  issue: HoursIssue,
  w: Words,
  locale: Locale,
): string {
  const when = activity.endTime
    ? fmt(w.range, { start: activity.startTime ?? "", end: activity.endTime })
    : fmt(w.from, { start: activity.startTime ?? "" });
  const lines = place ? weekHours(place, w, locale) : [];
  const hours = lines.length ? fmt(w.regularHours, { hours: lines.join("; ") }) : "";
  return fmt(w.fix, {
    title: activity.title,
    day: day.dayNumber,
    date: formatDay(day.date, locale),
    when,
    issue: issue.message,
    hours,
  });
}
