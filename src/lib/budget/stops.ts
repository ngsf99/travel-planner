import "server-only";

import { createHash } from "node:crypto";

import type { Locale } from "@/i18n/config";
import { estimateStops } from "@/lib/ai/stops";
import type { ItinerarySnapshot, ParsedCost, StopEstimate, TripBrief } from "@/lib/trips/types";

import { saveExtras } from "./extras";

/** Bump when the stop-estimate prompt or its output changes. */
const STOPS_VERSION = 2;
/** Stops per Claude call. */
const BATCH = 60;

type TripForStops = {
  language: Locale;
  id: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  childAges: number[];
  budget: string | null;
  brief: TripBrief;
};

export type StopRequest = {
  activityId: string;
  day: number;
  category: string;
  title: string;
  cost: string | null;
  /** The plan gives no usable price. */
  needsPrice: boolean;
  /** Children are coming and the price is (or may be) per person. */
  needsChildPrices: boolean;
  /** It costs something, so whether it's paid in cash matters. */
  needsPayment: boolean;
};

/**
 * Stops that need a guess: no usable price (except hotel and transport stops, which the trip
 * costs already cover), children's prices for per-person prices, and whether paid stops are
 * usually paid in cash. Only meaningful once every cost note has been read.
 */
export function stopRequests(snapshot: ItinerarySnapshot, parsed: Map<string, ParsedCost>, childAges: number[]): StopRequest[] {
  const requests: StopRequest[] = [];
  for (const day of snapshot.days) {
    for (const activity of day.activities) {
      const text = activity.costEstimate?.trim() || null;
      const cost = text ? parsed.get(text) : undefined;
      if (cost?.free) continue;
      const noPrice = !cost || cost.parts.length === 0;
      const needsPrice = noPrice && activity.category !== "lodging" && activity.category !== "transport";
      const perPerson = cost?.parts.some((part) => part.per === "person") ?? false;
      const needsChildPrices = childAges.length > 0 && (perPerson || needsPrice);
      const needsPayment = !noPrice || needsPrice;
      if (needsPrice || needsChildPrices || needsPayment) {
        requests.push({
          activityId: activity.id,
          day: day.dayNumber,
          category: activity.category,
          title: activity.title,
          cost: text,
          needsPrice,
          needsChildPrices,
          needsPayment,
        });
      }
    }
  }
  return requests;
}

export function stopsKey(trip: TripForStops, requests: StopRequest[]): string {
  return createHash("sha1")
    .update(JSON.stringify([STOPS_VERSION, trip.destination, trip.budget, trip.childAges, requests]))
    .digest("base64url")
    .slice(0, 16);
}

const range = (min: number, max: number) =>
  Number.isFinite(min) && Number.isFinite(max) ? { min: Math.max(0, Math.min(min, max)), max: Math.max(0, min, max) } : null;

/** Asks Claude for the stops' missing prices and children's prices, and saves them on the trip. */
export async function fillStopEstimates(input: {
  trip: TripForStops;
  requests: StopRequest[];
  currency: string | null;
}): Promise<void> {
  const { trip, requests } = input;
  const stops: Record<string, StopEstimate> = {};
  for (let i = 0; i < requests.length; i += BATCH) {
    const batch = requests.slice(i, i + BATCH).map((request, j) => ({ ...request, id: `s${j + 1}` }));
    const out = await estimateStops({
      trip: {
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        travelers: trip.travelers,
        budget: trip.budget,
        brief: trip.brief,
        language: trip.language,
      },
      childAges: trip.childAges,
      currency: input.currency,
      stops: batch,
    });
    const currency = out.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Unexpected currency "${out.currency}"`);
    const byId = new Map(out.stops.map((stop) => [stop.id, stop]));
    for (const request of batch) {
      const answer = byId.get(request.id);
      if (!answer) continue;
      const price = request.needsPrice && answer.price ? range(answer.price.min, answer.price.max) : null;
      const children = request.needsChildPrices
        ? answer.children.map((c) => range(c.min, c.max)).filter((c) => c !== null)
        : [];
      stops[request.activityId] = {
        currency,
        adult: price && answer.price ? (answer.price.free ? { min: 0, max: 0, per: "person" } : { ...price, per: answer.price.per }) : null,
        children: children.length === trip.childAges.length && children.length > 0 ? children : null,
        payment: answer.payment,
      };
    }
  }
  await saveExtras(trip.id, { stopEstimates: { key: stopsKey(trip, requests), stops } });
}
