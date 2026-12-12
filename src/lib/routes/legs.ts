import "server-only";

import { and, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { travelLegs } from "@/db/schema";
import type { TransitLegInput } from "@/lib/ai/prompts";
import { estimateTransit } from "@/lib/ai/transit";
import { addDays, normalizeTime, weekday } from "@/lib/dates";
import { distanceKm } from "@/lib/geo";
import type { ItinerarySnapshot, PlaceInfo, TransitStep, TravelLeg, TravelMode } from "@/lib/trips/types";

import { computeRoute } from "./google";

/** Google's terms allow only temporary caching of route results; refresh after this. */
export const ROUTE_TTL_DAYS = 30;
/** A walk up to this long is shown on its own; anything longer also gets transit and driving. */
const SHORT_WALK_MINUTES = 20;
/** Never ask for a walk longer than this, or transit/driving for hops shorter than that. */
const MAX_WALK_KM = 6;
const MIN_RIDE_KM = 1;
/** Safety caps for one fill: a long trip has maybe 100 legs. */
const MAX_REQUESTS_PER_FILL = 200;
const CONCURRENCY = 6;

const MODE_ORDER: TravelMode[] = ["walk", "transit", "drive"];
/** Legs per Claude call when estimating Japanese transit. */
const ESTIMATE_BATCH = 20;

/**
 * Google's Routes API returns no public transport anywhere in Japan, though the Google Maps app
 * shows it (likely a data-licence limit). Transit for those legs is estimated by Claude instead,
 * so every Japanese transit row in the cache is an estimate.
 */
const inJapan = (place: PlaceInfo) => /\bJapan\b|日本/.test(place.address ?? "");
export const transitUnavailable = (pair: LegPair) => inJapan(pair.from) && inJapan(pair.to);

/** Two consecutive stops with a map location on the same day (stops without one are skipped). */
export type LegPair = {
  fromActivityId: string;
  toActivityId: string;
  from: PlaceInfo;
  to: PlaceInfo;
  date: string;
  /** When the traveler sets off, "HH:MM" local, if known. */
  departAt: string | null;
};

export function legPairs(snapshot: ItinerarySnapshot, placesById: Record<string, PlaceInfo>): LegPair[] {
  const pairs: LegPair[] = [];
  for (const day of snapshot.days) {
    let prev: { activityId: string; place: PlaceInfo; departAt: string | null } | null = null;
    for (const activity of day.activities) {
      const place = activity.placeId ? placesById[activity.placeId] : undefined;
      if (!place) continue;
      if (prev && prev.place.id !== place.id) {
        pairs.push({
          fromActivityId: prev.activityId,
          toActivityId: activity.id,
          from: prev.place,
          to: place,
          date: day.date,
          departAt: prev.departAt,
        });
      }
      prev = { activityId: activity.id, place, departAt: activity.endTime ?? activity.startTime };
    }
  }
  return pairs;
}

/** Which modes are worth asking Google about for this hop. */
function modesFor(pair: LegPair): TravelMode[] {
  const km = distanceKm(pair.from, pair.to);
  const modes: TravelMode[] = [];
  if (km <= MAX_WALK_KM) modes.push("walk");
  if (km >= MIN_RIDE_KM) modes.push("transit", "drive");
  return modes;
}

type LegRow = typeof travelLegs.$inferSelect;
const rowKey = (from: string, to: string, mode: TravelMode) => `${from}|${to}|${mode}`;

async function freshRows(pairs: LegPair[]): Promise<Map<string, LegRow>> {
  if (pairs.length === 0) return new Map();
  const fromIds = [...new Set(pairs.map((p) => p.from.id))];
  const toIds = [...new Set(pairs.map((p) => p.to.id))];
  const cutoff = Date.now() - ROUTE_TTL_DAYS * 24 * 60 * 60 * 1000;
  const rows = await db
    .select()
    .from(travelLegs)
    .where(and(inArray(travelLegs.fromPlaceId, fromIds), inArray(travelLegs.toPlaceId, toIds)));
  return new Map(
    rows
      // Transit routes saved before steps were stored count as missing, so they're fetched again.
      .filter((row) => row.fetchedAt.getTime() > cutoff)
      .filter((row) => !(row.mode === "transit" && row.durationSeconds !== null && row.steps === null))
      // Estimated routes in Japan (no distance) saved before Japanese names were kept are redone once.
      .filter((row) => !(row.mode === "transit" && row.distanceMeters === null && row.steps?.some((s) => s.kind === "ride" && s.ja?.line === undefined)))
      .map((row) => [rowKey(row.fromPlaceId, row.toPlaceId, row.mode), row]),
  );
}

/**
 * Travel legs for an itinerary from the cache only (no Google calls), plus how many legs still
 * need fetching. Cheap enough to run on every page load.
 */
export async function cachedLegs(pairs: LegPair[]): Promise<{ legs: Record<string, TravelLeg>; missing: number }> {
  const rows = await freshRows(pairs);
  const legs: Record<string, TravelLeg> = {};
  let missing = 0;
  for (const pair of pairs) {
    const found = modesFor(pair).map((mode) => rows.get(rowKey(pair.from.id, pair.to.id, mode)));
    if (found.some((row) => row === undefined)) {
      missing++;
      continue;
    }
    legs[pair.toActivityId] = toLeg(pair, found as LegRow[]);
  }
  return { legs, missing };
}

function toLeg(pair: LegPair, rows: LegRow[]): TravelLeg {
  const routed = rows
    .filter((row) => row.durationSeconds !== null)
    // Google sometimes answers a transit request with a walk only; that's not a transit option.
    .filter((row) => row.mode !== "transit" || (row.steps ?? []).some((step) => step.kind === "ride"))
    .sort((a, b) => MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode))
    .map((row) => ({
      mode: row.mode,
      minutes: Math.max(1, Math.round((row.durationSeconds ?? 0) / 60)),
      meters: row.distanceMeters ?? 0,
      polyline: row.polyline,
      transit: row.steps
        ? {
            transfers: Math.max(0, row.steps.filter((step) => step.kind === "ride").length - 1),
            steps: row.steps,
            estimated: transitUnavailable(pair),
          }
        : undefined,
    }));

  const walk = routed.find((o) => o.mode === "walk");
  const rides = routed.filter((o) => o.mode !== "walk");
  // A short walk says it all. Otherwise show the rides, falling back to a long walk if that's all there is.
  const shown = walk && walk.minutes <= SHORT_WALK_MINUTES ? [walk] : rides.length ? rides : routed;

  return {
    fromActivityId: pair.fromActivityId,
    options: shown.map(({ mode, minutes, meters, transit }) => ({ mode, minutes, meters, transit })),
    fastestMinutes: routed.length ? Math.min(...routed.map((o) => o.minutes)) : null,
    polyline: shown[0]?.polyline ?? null,
  };
}

/**
 * Fetches every leg the cache is missing and saves it. Rejects if a request failed in a way
 * worth telling the traveler about (results that did arrive are still saved).
 */
export async function fillMissingLegs(pairs: LegPair[]): Promise<void> {
  const rows = await freshRows(pairs);
  const jobs = new Map<string, { pair: LegPair; mode: TravelMode }>();
  for (const pair of pairs) {
    for (const mode of modesFor(pair)) {
      const key = rowKey(pair.from.id, pair.to.id, mode);
      if (!rows.has(key) && !jobs.has(key)) jobs.set(key, { pair, mode });
    }
  }
  const all = [...jobs.values()].slice(0, MAX_REQUESTS_PER_FILL);
  if (all.length === 0) return;
  // Japanese transit goes to Claude in batches; everything else to Google.
  const isEstimate = (job: { pair: LegPair; mode: TravelMode }) => job.mode === "transit" && transitUnavailable(job.pair);
  const toEstimate = all.filter(isEstimate).map((job) => job.pair);
  const queue = all.filter((job) => !isEstimate(job));

  const results: (typeof travelLegs.$inferInsert)[] = [];
  let failure: unknown = null;
  const now = new Date();

  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const departure = job.mode === "transit" ? transitDeparture(job.pair, now) : undefined;
        const route = await computeRoute(job.pair.from.id, job.pair.to.id, job.mode, departure);
        results.push({
          fromPlaceId: job.pair.from.id,
          toPlaceId: job.pair.to.id,
          mode: job.mode,
          durationSeconds: route?.durationSeconds ?? null,
          distanceMeters: route?.distanceMeters ?? null,
          polyline: route?.polyline ?? null,
          steps: route?.steps ?? null,
          fetchedAt: now,
        });
      } catch (error) {
        failure ??= error;
      }
    }
  }
  async function estimates() {
    for (let i = 0; i < toEstimate.length; i += ESTIMATE_BATCH) {
      try {
        results.push(...(await estimateBatch(toEstimate.slice(i, i + ESTIMATE_BATCH), now)));
      } catch (error) {
        failure ??= error;
      }
    }
  }
  await Promise.all([...Array.from({ length: CONCURRENCY }, worker), estimates()]);

  if (results.length > 0) {
    await db
      .insert(travelLegs)
      .values(results)
      .onConflictDoUpdate({
        target: [travelLegs.fromPlaceId, travelLegs.toPlaceId, travelLegs.mode],
        set: {
          durationSeconds: sql`excluded.duration_seconds`,
          distanceMeters: sql`excluded.distance_meters`,
          polyline: sql`excluded.polyline`,
          steps: sql`excluded.steps`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }
  if (failure) throw failure;
}

/** Asks Claude for Google Maps-style transit routes for up to ESTIMATE_BATCH Japanese legs. */
async function estimateBatch(pairs: LegPair[], now: Date): Promise<(typeof travelLegs.$inferInsert)[]> {
  const place = (p: PlaceInfo) => ({ name: p.name, address: p.address, lat: p.lat, lng: p.lng });
  const inputs: TransitLegInput[] = pairs.map((pair, i) => ({
    id: `l${i + 1}`,
    from: place(pair.from),
    to: place(pair.to),
    setsOff: `${weekday(pair.date)}${pair.departAt ? ` around ${pair.departAt}` : ""}`,
  }));
  const { legs } = await estimateTransit(inputs);
  const byId = new Map(legs.map((leg) => [leg.id, leg]));

  return pairs.map((pair, i) => {
    const leg = byId.get(`l${i + 1}`);
    const steps: TransitStep[] = (leg?.possible ? leg.steps : []).flatMap((step): TransitStep[] => {
      const minutes = Math.max(1, Math.round(step.minutes));
      if (step.kind === "walk") return [{ kind: "walk", minutes, meters: 0 }];
      if (!step.line.trim() && !step.line_name.trim()) return [];
      return [
        {
          kind: "ride",
          vehicle: step.vehicle,
          line: (step.line.trim() || step.line_name.trim()).slice(0, 24),
          lineName: step.line_name.trim(),
          color: null,
          textColor: null,
          headsign: step.headsign.trim() || null,
          from: step.from.trim(),
          to: step.to.trim(),
          stops: step.stops > 0 ? step.stops : null,
          minutes,
          ja: {
            line: (step.line_ja.trim() || step.line.trim() || step.line_name_ja.trim()).slice(0, 24),
            lineName: step.line_name_ja.trim() || step.line_name.trim(),
            headsign: step.headsign_ja.trim() || step.headsign.trim() || null,
            from: step.from_ja.trim() || step.from.trim(),
            to: step.to_ja.trim() || step.to.trim(),
          },
        },
      ];
    });
    const rides = steps.some((step) => step.kind === "ride");
    const total = leg && leg.total_minutes > 0 ? leg.total_minutes : steps.reduce((sum, step) => sum + step.minutes, 0);
    return {
      fromPlaceId: pair.from.id,
      toPlaceId: pair.to.id,
      mode: "transit" as const,
      // "Not possible" is saved as no route, like Google's answer, so it isn't asked again.
      durationSeconds: rides ? total * 60 : null,
      distanceMeters: null,
      polyline: null,
      steps: rides ? steps : null,
      fetchedAt: now,
    };
  });
}

/**
 * Transit timetables are only available from 7 days ago to 100 days ahead, and most trips are
 * further out. Use the trip date when it's in range, otherwise the next same weekday, at the time
 * the traveler sets off. Local time is estimated from longitude (15° per hour): close enough to
 * pick the right part of the day.
 */
function transitDeparture(pair: LegPair, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  let date = pair.date;
  if (date <= today || date > addDays(today, 90)) {
    const tripWeekday = new Date(`${pair.date}T00:00:00Z`).getUTCDay();
    date = addDays(today, 2);
    while (new Date(`${date}T00:00:00Z`).getUTCDay() !== tripWeekday) date = addDays(date, 1);
  }
  const [hours, minutes] = (normalizeTime(pair.departAt) ?? "11:00").split(":").map(Number);
  const offsetHours = Math.round(pair.from.lng / 15);
  const utc = Date.parse(`${date}T00:00:00Z`) + ((hours - offsetHours) * 60 + minutes) * 60_000;
  return new Date(utc).toISOString();
}
