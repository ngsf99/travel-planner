// Date helpers for "YYYY-MM-DD" strings. Everything runs in UTC so a calendar date never
// shifts with the server's or browser's time zone.

import { DEFAULT_LOCALE, INTL_LOCALE, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";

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

export type Countdown =
  | { phase: "before"; days: number }
  | { phase: "during"; day: number; total: number }
  | { phase: "after"; days: number };

/** Where today falls against a trip. Dates are YYYY-MM-DD. Words come from countdownText(). */
export function countdown(start: string, end: string, today: string): Countdown {
  if (today < start) return { phase: "before", days: tripLength(today, start) - 1 };
  if (today <= end) return { phase: "during", day: tripLength(start, today), total: tripLength(start, end) };
  return { phase: "after", days: tripLength(end, today) - 1 };
}

/**
 * The countdown in words: a label and value for two-line slots ("Starts in" / "110 days",
 * "Happening now" / "Day 2 of 5", "Ended" / "3 days ago") and a phrase for one line
 * ("In 110 days", "Tomorrow", "Day 2 of 5", "Ended 3 days ago").
 */
export function countdownText(
  c: Countdown,
  t: Dictionary,
  locale: Locale,
): { label: string; value: string; phrase: string } {
  const w = t.countdown;
  if (c.phase === "before") {
    if (c.days === 1) return { label: w.starts, value: w.tomorrow, phrase: w.tomorrow };
    return { label: w.startsIn, value: plural(locale, w.days, c.days), phrase: plural(locale, w.inDays, c.days) };
  }
  if (c.phase === "during") {
    const value = fmt(w.dayOf, { day: c.day, total: c.total });
    return { label: w.happeningNow, value, phrase: value };
  }
  if (c.days === 1) return { label: w.ended, value: w.yesterday, phrase: w.endedYesterday };
  return { label: w.ended, value: plural(locale, w.daysAgo, c.days), phrase: plural(locale, w.endedAgo, c.days) };
}

// Display formats. Every one takes the page's locale and defaults to English, so prompts and
// other machine-facing text (which call these without one) stay English.

function dateFormat(locale: Locale, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: "UTC", ...options });
}

/** "Fri" / "金" */
export function weekday(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  return dateFormat(locale, { weekday: "short" }).format(toUtc(iso));
}

/** "Apr" / "4月" */
export function monthShort(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  const text = dateFormat(locale, { month: "short" }).format(toUtc(iso));
  // en-GB writes September as "Sept"; tiles have room for three letters.
  return locale === "en" ? text.slice(0, 3) : text;
}

/** "10 Apr" / "4月10日" */
export function formatDayMonth(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  return dateFormat(locale, { day: "numeric", month: "short" }).format(toUtc(iso));
}

/** "Fri 10 Apr" / "4月10日(金)" */
export function formatDay(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  return dateFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(toUtc(iso));
}

/**
 * "10 – 13 Apr 2026", across months "28 Apr – 2 May 2026".
 * Japanese: "2026年4月10日～13日", "2026年4月28日～5月2日".
 */
export function formatRange(start: string, end: string, locale: Locale = DEFAULT_LOCALE): string {
  const s = toUtc(start);
  const e = toUtc(end);
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear();
  const sameMonth = sameYear && s.getUTCMonth() === e.getUTCMonth();
  if (locale === "ja") {
    const ymd = (d: Date) => `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
    if (!sameYear) return `${ymd(s)}～${ymd(e)}`;
    if (!sameMonth) return `${ymd(s)}～${e.getUTCMonth() + 1}月${e.getUTCDate()}日`;
    return `${ymd(s)}～${e.getUTCDate()}日`;
  }
  const full = dateFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const endText = full.format(e);
  if (!sameYear) return `${full.format(s)} – ${endText}`;
  if (!sameMonth) return `${formatDayMonth(start, locale)} – ${endText}`;
  return `${s.getUTCDate()} – ${endText}`;
}

/**
 * "7 – 13 Sep", across months "28 Sep – 4 Oct". No year, for "this time of year" labels.
 * Japanese: "9月7日～13日", "9月28日～10月4日".
 */
export function formatDayMonthRange(start: string, end: string, locale: Locale = DEFAULT_LOCALE): string {
  const s = toUtc(start);
  const e = toUtc(end);
  const sameMonth = s.getUTCMonth() === e.getUTCMonth();
  if (locale === "ja") {
    return `${formatDayMonth(start, locale)}～${sameMonth ? `${e.getUTCDate()}日` : formatDayMonth(end, locale)}`;
  }
  const endText = formatDayMonth(end, locale);
  return sameMonth ? `${s.getUTCDate()} – ${endText}` : `${formatDayMonth(start, locale)} – ${endText}`;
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
