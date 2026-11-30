import "server-only";

import { addDays, tripLength } from "@/lib/dates";
import type { LatLng } from "@/lib/places/google";

// Typical temperatures from Open-Meteo's historical weather API (ERA5 reanalysis).
// Free for non-commercial use, no API key. Data is CC BY 4.0, so the UI credits Open-Meteo.
const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
const YEARS = 10;
const MIN_WINDOW_DAYS = 7;
// The archive runs about 5 days behind today; leave a little margin.
const ARCHIVE_LAG_DAYS = 7;

/** A message that's safe to show the traveler. */
export class WeatherError extends Error {}

export type TemperatureAverages = {
  windowStart: string;
  windowEnd: string;
  avgHighC: number;
  avgLowC: number;
  years: number;
};

const AREA_RADIUS_KM = 3;

/**
 * Where the trip mostly happens: the stop with the most other stops within 3 km (ties go to the
 * one closest to everything). An average point, or even the middle stop, can land somewhere
 * unrepresentative; Madeira's map center is on a 1,500 m peak and its middle stop at 550 m.
 */
export function mainArea(points: LatLng[]): LatLng | null {
  let best: LatLng | null = null;
  let bestNearby = -1;
  let bestTotal = Infinity;
  for (const candidate of points) {
    let nearby = 0;
    let total = 0;
    for (const other of points) {
      const km = distanceKm(candidate, other);
      total += km;
      if (km <= AREA_RADIUS_KM) nearby++;
    }
    if (nearby > bestNearby || (nearby === bestNearby && total < bestTotal)) {
      best = candidate;
      bestNearby = nearby;
      bestTotal = total;
    }
  }
  return best;
}

/** Flat-earth distance: plenty accurate to compare stops within one trip. */
function distanceKm(a: LatLng, b: LatLng): number {
  const x = (b.lng - a.lng) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return 111.2 * Math.hypot(x, b.lat - a.lat);
}

/** The trip dates, widened to at least a week centred on the trip, so short trips get a weekly average. */
export function averagingWindow(start: string, end: string): { start: string; end: string } {
  const extra = MIN_WINDOW_DAYS - tripLength(start, end);
  if (extra <= 0) return { start, end };
  const before = Math.floor(extra / 2);
  return { start: addDays(start, -before), end: addDays(end, extra - before) };
}

/**
 * Average daily high and low for the trip's time of year, over the last ten years that are
 * already in the archive. One request per year keeps each under Open-Meteo's two-week call size.
 */
export async function typicalTemperatures(
  point: LatLng,
  start: string,
  end: string,
  today: string,
): Promise<TemperatureAverages> {
  const window = averagingWindow(start, end);
  const latest = addDays(today, -ARCHIVE_LAG_DAYS);

  const ranges: { start: string; end: string }[] = [];
  for (let back = 0; ranges.length < YEARS && back < 50; back++) {
    const range = { start: shiftYears(window.start, back), end: shiftYears(window.end, back) };
    if (range.end <= latest) ranges.push(range);
  }

  const results = await Promise.allSettled(ranges.map((range) => fetchDailyWithRetry(point, range)));
  const highs: number[] = [];
  const lows: number[] = [];
  let years = 0;
  for (const result of results) {
    if (result.status === "rejected") {
      console.warn("[weather] Open-Meteo request failed:", result.reason);
      continue;
    }
    if (result.value.highs.length === 0 || result.value.lows.length === 0) continue;
    years++;
    highs.push(...result.value.highs);
    lows.push(...result.value.lows);
  }

  if (years < 3) {
    throw new WeatherError("Couldn't get past temperatures for this place right now. Try again in a minute.");
  }
  return { windowStart: window.start, windowEnd: window.end, avgHighC: mean(highs), avgLowC: mean(lows), years };
}

type DailyResponse = {
  daily?: { temperature_2m_max?: (number | null)[]; temperature_2m_min?: (number | null)[] };
};

/**
 * Requests normally take about a second, but now and then one stalls while connecting. Give up on
 * it quickly and retry once, so a single stuck connection neither costs a year of data nor
 * keeps the card loading for long.
 */
async function fetchDailyWithRetry(point: LatLng, range: { start: string; end: string }) {
  try {
    return await fetchDaily(point, range);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return fetchDaily(point, range);
  }
}

async function fetchDaily(point: LatLng, range: { start: string; end: string }) {
  const params = new URLSearchParams({
    latitude: point.lat.toFixed(4),
    longitude: point.lng.toFixed(4),
    start_date: range.start,
    end_date: range.end,
    daily: "temperature_2m_max,temperature_2m_min",
    timezone: "auto",
  });
  const response = await fetch(`${ARCHIVE_URL}?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) {
    throw new Error(`Open-Meteo ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  const data = (await response.json()) as DailyResponse;
  return { highs: numbers(data.daily?.temperature_2m_max), lows: numbers(data.daily?.temperature_2m_min) };
}

const numbers = (list: (number | null)[] | undefined) =>
  (list ?? []).filter((value): value is number => typeof value === "number" && Number.isFinite(value));

const mean = (list: number[]) => Math.round((list.reduce((sum, v) => sum + v, 0) / list.length) * 10) / 10;

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Same calendar date `years` earlier. 29 Feb becomes 28 Feb in non-leap years. */
function shiftYears(iso: string, years: number): string {
  const year = Number(iso.slice(0, 4)) - years;
  const monthDay = iso.slice(5) === "02-29" && !isLeapYear(year) ? "02-28" : iso.slice(5);
  return `${String(year).padStart(4, "0")}-${monthDay}`;
}
