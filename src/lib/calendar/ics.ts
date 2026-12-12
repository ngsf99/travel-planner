// Pure: builds an iCalendar file (.ics, RFC 5545) from a trip's plan and its book-ahead list,
// for Google Calendar, Apple Calendar and Outlook. No I/O.

import type { Locale } from "@/i18n/config";
import { DICTIONARIES, type Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import { addDays, formatDay, formatDayMonth, normalizeTime } from "@/lib/dates";
import type { BookAheadRow, ItinerarySnapshot, PlaceInfo, SnapshotActivity, TravelLeg } from "@/lib/trips/types";

/** A whole day, or a wall-clock time in an IANA zone (null zone = "floating": the calendar's own zone). */
export type When = { date: string } | { date: string; time: string; zone: string | null };

export type CalendarEvent = {
  /** Stable across exports, so calendars can match an event to the one imported before. */
  uid: string;
  start: When;
  end: When;
  summary: string;
  description?: string;
  location?: string;
  geo?: { lat: number; lng: number };
  url?: string;
  /** Shown as free time (reminders), instead of busy. */
  free?: boolean;
  /** A pop-up this many minutes before the start (for all-day events, before midnight). */
  alarmMinutes?: number;
};

// ---------------------------------------------------------------------------------------------
// Time zones

export function isTimeZone(zone: string | null | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** How far the zone's wall clock is ahead of UTC at a moment, in ms. */
function zoneOffset(utcMs: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - utcMs;
}

/** "2027-03-12" + "10:00" in "Asia/Tokyo" → the UTC moment (DST-aware, through Intl). */
export function zonedToUtc(date: string, time: string, zone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  // Twice, so a time just after a DST change uses the offset in force at that time.
  let utc = wall - zoneOffset(wall, zone);
  utc = wall - zoneOffset(utc, zone);
  return new Date(utc);
}

/** Today's date in a zone ("2026-12-07"), or in UTC when the zone is unknown. */
export function todayIn(zone: string | null, now = new Date()): string {
  if (!isTimeZone(zone)) return now.toISOString().slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The time zone most of the trip's places are in, or null when none is known. */
export function mainZone(snapshot: ItinerarySnapshot, places: Record<string, PlaceInfo>): string | null {
  const counts = new Map<string, number>();
  for (const activity of snapshot.days.flatMap((d) => d.activities)) {
    const zone = activity.placeId ? places[activity.placeId]?.timeZone : null;
    if (isTimeZone(zone)) counts.set(zone, (counts.get(zone) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Events

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const fromMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "12 Mar" */
/** Book-ahead links carry fixed English labels for the two generic ones. */
function linkLabel(label: string, t: Dictionary): string {
  if (label === "Search") return t.trip.bookAhead.search;
  if (label === "Google Maps") return t.trip.timeline.googleMaps;
  return label;
}

/** The language events are written in: the owner's page language, or the subscriber's. */
export type CalendarWords = { t: Dictionary; locale: Locale };

const ENGLISH: CalendarWords = { t: DICTIONARIES.en, locale: "en" };

function formatMinutes(minutes: number, t: Dictionary): string {
  const w = t.trip.timeline;
  if (minutes < 60) return fmt(w.minutes, { m: minutes });
  const rest = minutes % 60;
  return rest ? fmt(w.hoursMinutes, { h: Math.floor(minutes / 60), m: rest }) : fmt(w.hours, { h: minutes / 60 });
}

/** "12 min walk", "≈ 25 min transit (1 transfer) · 15 min drive". */
function travelText(leg: TravelLeg | undefined, { t, locale }: CalendarWords): string | null {
  if (!leg?.options.length) return null;
  const c = t.trip.calendar;
  return leg.options
    .map((option) => {
      const rides = option.transit?.steps.some((s) => s.kind === "ride");
      const transfers = rides && option.transit ? option.transit.transfers : null;
      const changes = transfers === null ? "" : transfers === 0 ? c.direct : plural(locale, c.transfers, transfers);
      const mode = t.trip.timeline.modes[option.mode];
      return `${option.transit?.estimated ? "≈ " : ""}${formatMinutes(option.minutes, t)} ${mode}${changes}`;
    })
    .join(" · ");
}

function location(activity: SnapshotActivity, place: PlaceInfo | undefined): string | undefined {
  if (!place) return activity.placeQuery?.trim() || undefined;
  if (!place.address) return place.name;
  return place.address.startsWith(place.name) ? place.address : `${place.name}, ${place.address}`;
}

/**
 * One event per stop, in each place's own time zone (else the trip's). Stops with times become
 * timed events (an hour long when there's no end time; an end before the start runs past
 * midnight); stops without a time become all-day events on their day.
 */
export function stopEvents(input: {
  snapshot: ItinerarySnapshot;
  places: Record<string, PlaceInfo>;
  travel: Record<string, TravelLeg>;
  /** The trip's time zone, for stops whose place has none. Null = floating times. */
  zone: string | null;
  words?: CalendarWords;
}): CalendarEvent[] {
  const words = input.words ?? ENGLISH;
  const c = words.t.trip.calendar;
  const events: CalendarEvent[] = [];
  for (const day of input.snapshot.days) {
    for (const activity of day.activities) {
      const place = activity.placeId ? input.places[activity.placeId] : undefined;
      const zone = isTimeZone(place?.timeZone) ? place.timeZone : input.zone;
      const startTime = normalizeTime(activity.startTime);
      let start: When;
      let end: When;
      if (startTime) {
        const from = toMinutes(startTime);
        const endTime = normalizeTime(activity.endTime);
        const to = endTime ? toMinutes(endTime) : from + 60;
        const nextDay = to < from || to >= 24 * 60;
        start = { date: day.date, time: startTime, zone };
        end = { date: nextDay ? addDays(day.date, 1) : day.date, time: endTime ?? fromMinutes(to), zone };
      } else {
        start = { date: day.date };
        end = { date: addDays(day.date, 1) };
      }

      const travel = travelText(input.travel[activity.id], words);
      const description = [
        fmt(c.dayTitle, { day: day.dayNumber, title: day.title }),
        activity.description,
        activity.tips && fmt(c.tip, { text: activity.tips }),
        activity.costEstimate && fmt(c.cost, { text: activity.costEstimate }),
        travel && fmt(c.gettingHere, { text: travel }),
        place?.googleMapsUri && fmt(c.googleMaps, { url: place.googleMapsUri }),
      ]
        .filter(Boolean)
        .join("\n");

      events.push({
        uid: `stop-${activity.id}@travel-planner`,
        start,
        end,
        summary: activity.title,
        description,
        location: location(activity, place),
        geo: place ? { lat: place.lat, lng: place.lng } : undefined,
        url: place?.googleMapsUri ?? undefined,
      });
    }
  }
  return events;
}

/**
 * Book-ahead deadlines as all-day reminders ("Book 麺処京都五行 by 12 Mar"), with a pop-up at 9:00
 * the day before. Late items land on today. Items released on a fixed schedule also get a
 * "Bookings open" event, at the release time when it's known. Booked and dismissed items are left out.
 */
export function bookingReminderEvents(input: {
  tripId: string;
  rows: BookAheadRow[];
  /** In the destination's zone (`todayIn`), so overdue reminders land on the traveler's today. */
  today: string;
  /** The destination's time zone, for release times like "10:00". */
  zone: string | null;
  words?: CalendarWords;
}): CalendarEvent[] {
  const { t, locale } = input.words ?? ENGLISH;
  const c = t.trip.calendar;
  const day = (iso: string) => formatDay(iso, locale);
  const shortDate = (iso: string) => formatDayMonth(iso, locale);
  const events: CalendarEvent[] = [];
  for (const row of input.rows) {
    if (row.dismissed || row.status === "booked") continue;
    const name = row.localName.trim() || row.title;
    const late = row.status === "late";
    const date = late ? input.today : row.bookBy;
    const opens = row.opensOn
      ? row.opensAt
        ? fmt(c.opensAt, { date: day(row.opensOn), time: row.opensAt })
        : fmt(c.opens, { date: day(row.opensOn) })
      : null;
    const need = c[row.need];
    const description = [
      name !== row.title && row.title,
      row.dayNumber
        ? fmt(c.forDay, { need, day: row.dayNumber, date: day(row.date) })
        : fmt(c.forTrip, { need, date: day(row.date) }),
      row.reason,
      row.how && fmt(c.how, { text: row.how }),
      opens,
      ...row.links.map((link) => `${linkLabel(link.label, t)}: ${link.url}`),
    ]
      .filter(Boolean)
      .join("\n");
    const id = row.key.replace(/[^A-Za-z0-9-]/g, "-");

    events.push({
      uid: `book-${input.tripId}-${id}@travel-planner`,
      start: { date },
      end: { date: addDays(date, 1) },
      summary: fmt(late ? c.bookNow : c.bookBy, { name, date: shortDate(row.bookBy) }),
      description,
      free: true,
      alarmMinutes: 15 * 60,
    });

    if (row.opensOn && row.opensOn >= input.today && !late) {
      const time = normalizeTime(/^\d{1,2}:\d{2}/.exec(row.opensAt.trim())?.[0]);
      const timed = time && input.zone;
      events.push({
        uid: `opens-${input.tripId}-${id}@travel-planner`,
        start: timed ? { date: row.opensOn, time, zone: input.zone } : { date: row.opensOn },
        end: timed
          ? { date: row.opensOn, time: fromMinutes(Math.min(toMinutes(time) + 15, 24 * 60 - 1)), zone: input.zone }
          : { date: addDays(row.opensOn, 1) },
        summary: !timed && row.opensAt ? fmt(c.opensTitleAt, { name, time: row.opensAt }) : fmt(c.opensTitle, { name }),
        description,
        free: true,
        alarmMinutes: timed ? 15 : 15 * 60,
      });
    }
  }
  return events;
}

// ---------------------------------------------------------------------------------------------
// Serializing

const compactDate = (iso: string) => iso.replaceAll("-", "");

function dateTimeProperty(name: "DTSTART" | "DTEND", when: When): string {
  if (!("time" in when)) return `${name};VALUE=DATE:${compactDate(when.date)}`;
  if (!when.zone) return `${name}:${compactDate(when.date)}T${when.time.replace(":", "")}00`;
  // UTC needs no VTIMEZONE block, and every calendar app reads it the same way.
  const utc = zonedToUtc(when.date, when.time, when.zone).toISOString();
  return `${name}:${utc.replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`;
}

/** TEXT values: backslash, semicolon, comma and line breaks are escaped. */
function escapeText(value: string): string {
  return value.replace(/\r/g, "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Lines longer than 75 bytes are folded, never inside a character (Japanese is 3 bytes each). */
function fold(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  let limit = 75;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
      limit = 74; // continuation lines start with a space
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function trigger(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `-PT${h ? `${h}H` : ""}${m || !h ? `${m}M` : ""}`;
}

export function toIcs(input: { name: string; zone: string | null; events: CalendarEvent[]; now: Date }): string {
  const stamp = input.now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Travel Planner//Trip calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(input.name)}`,
    ...(input.zone ? [`X-WR-TIMEZONE:${input.zone}`] : []),
  ];
  for (const event of input.events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${stamp}`,
      dateTimeProperty("DTSTART", event.start),
      dateTimeProperty("DTEND", event.end),
      `SUMMARY:${escapeText(event.summary)}`,
    );
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    if (event.geo) lines.push(`GEO:${event.geo.lat.toFixed(6)};${event.geo.lng.toFixed(6)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    if (event.url) lines.push(`URL:${event.url.replace(/[\r\n]/g, "")}`);
    if (event.free) lines.push("TRANSP:TRANSPARENT");
    if (event.alarmMinutes !== undefined) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeText(event.summary)}`,
        `TRIGGER:${trigger(event.alarmMinutes)}`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
