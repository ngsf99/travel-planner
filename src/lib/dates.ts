// Date helpers for "YYYY-MM-DD" strings. Everything runs in UTC so a calendar date never
// shifts with the server's or browser's time zone.

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value).getTime());
}

export function addDays(iso: string, days: number): string {
  return new Date(toUtc(iso).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Number of calendar days from start to end, counting both. */
export function tripLength(start: string, end: string): number {
  return Math.round((toUtc(end).getTime() - toUtc(start).getTime()) / DAY_MS) + 1;
}

/** "Starts in · 277 days", "Happening now · Day 2 of 5", "Ended · 3 days ago". Dates are YYYY-MM-DD. */
export function countdown(start: string, end: string, today: string): { label: string; value: string } {
  if (today < start) {
    const until = tripLength(today, start) - 1;
    return until === 1 ? { label: "Starts", value: "Tomorrow" } : { label: "Starts in", value: `${until} days` };
  }
  if (today <= end) {
    return { label: "Happening now", value: `Day ${tripLength(start, today)} of ${tripLength(start, end)}` };
  }
  const ago = tripLength(end, today) - 1;
  return { label: "Ended", value: ago === 1 ? "Yesterday" : `${ago} days ago` };
}

export function weekday(iso: string): string {
  return toUtc(iso).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}

/** "Fri 10 Apr" */
export function formatDay(iso: string): string {
  return toUtc(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "10 – 13 Apr 2026", or across months "28 Apr – 2 May 2026" */
export function formatRange(start: string, end: string): string {
  const s = toUtc(start);
  const e = toUtc(end);
  const opts = { timeZone: "UTC" } as const;
  const endText = e.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...opts });
  if (s.getUTCFullYear() !== e.getUTCFullYear()) {
    return `${s.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...opts })} – ${endText}`;
  }
  if (s.getUTCMonth() !== e.getUTCMonth()) {
    return `${s.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...opts })} – ${endText}`;
  }
  return `${s.getUTCDate()} – ${endText}`;
}

/** "7 – 13 Sep", or across months "28 Sep – 4 Oct". No year, for "this time of year" labels. */
export function formatDayMonthRange(start: string, end: string): string {
  const s = toUtc(start);
  const e = toUtc(end);
  const opts = { day: "numeric", month: "short", timeZone: "UTC" } as const;
  const endText = e.toLocaleDateString("en-GB", opts);
  if (s.getUTCMonth() === e.getUTCMonth()) return `${s.getUTCDate()} – ${endText}`;
  return `${s.toLocaleDateString("en-GB", opts)} – ${endText}`;
}

/** Accepts "9:00" or "09:00"; returns "09:00", or null for anything else. */
export function normalizeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}
