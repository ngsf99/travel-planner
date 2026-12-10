import "server-only";

import { createHash } from "node:crypto";

import { eq, sql } from "drizzle-orm";

import type { Locale } from "@/i18n/config";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { estimateExtras } from "@/lib/ai/extras";
import type { ExtrasEstimateOutput } from "@/lib/ai/schemas";
import { distanceKm } from "@/lib/geo";
import type {
  CostBasis,
  ExtraEstimate,
  ItinerarySnapshot,
  Money,
  PlaceInfo,
  TravelerProfile,
  TripBrief,
  TripExtras,
} from "@/lib/trips/types";

type TripForExtras = {
  language: Locale;
  id: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  childAges: number[];
  budget: string | null;
  brief: TripBrief;
  extraCosts: TripExtras | null;
};

type Keys = { tripKey: string; planKey: string };

/** Bump when the estimate prompt or its output changes, so saved estimates are redone. */
const ESTIMATE_VERSION = 5;

const hash = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("base64url").slice(0, 16);

/**
 * What the estimates depend on. Getting there, the stay and transfers depend on the trip (dates,
 * travelers, home); getting around and meals also on the plan, which changes with every chat edit.
 */
export function extrasKeys(trip: TripForExtras, profile: TravelerProfile, snapshot: ItinerarySnapshot): Keys {
  return {
    tripKey: hash([
      ESTIMATE_VERSION,
      trip.destination,
      trip.startDate,
      trip.endDate,
      trip.travelers,
      trip.budget,
      trip.brief.lodgingArea,
      profile.homeAirport,
      profile.dailyBudget,
      profile.transport,
      profile.passport,
      trip.childAges,
    ]),
    planKey: hash(
      snapshot.days.map((day) => [
        day.dayNumber,
        // Cost notes only where they can cover a trip cost (a hotel, a flight, a transfer), so
        // fixing a museum's price doesn't redo the meal estimates.
        day.activities.map((a) => [
          a.title,
          a.category,
          a.placeId,
          a.category === "transport" || a.category === "lodging" ? a.costEstimate : null,
        ]),
      ]),
    ),
  };
}

export const extrasStale = (extras: TripExtras | null, keys: Keys) =>
  extras?.tripKey !== keys.tripKey || extras?.planKey !== keys.planKey;

/** Straight-line km from the previous stop with a place, keyed by the activity travelled to. */
function stopHops(snapshot: ItinerarySnapshot, placesById: Record<string, PlaceInfo>): Map<string, number> {
  const hops = new Map<string, number>();
  for (const day of snapshot.days) {
    let prev: PlaceInfo | null = null;
    for (const activity of day.activities) {
      const place = activity.placeId ? placesById[activity.placeId] : undefined;
      if (!place) continue;
      if (prev && prev.id !== place.id) hops.set(activity.id, distanceKm(prev, place));
      prev = place;
    }
  }
  return hops;
}

const money = (min: number, max: number): Money | null => {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const low = Math.max(0, Math.min(min, max));
  const high = Math.max(0, min, max);
  return { min: low, max: high };
};

/** Turns Claude's answer into the estimate lines the budget shows. */
function toEstimates(out: ExtrasEstimateOutput, snapshot: ItinerarySnapshot, hasChildren: boolean): ExtraEstimate[] {
  const currency = out.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Unexpected currency "${out.currency}"`);
  const nights = Math.max(0, snapshot.days.length - 1);

  const basis = (counted: boolean, min: number, max: number, per: CostBasis["per"], unit: CostBasis["unit"]) => {
    const amount = counted ? money(min, max) : null;
    return amount && amount.max > 0 ? { amount, currency, per, unit } : null;
  };

  const dayNumbers = new Set(snapshot.days.map((d) => d.dayNumber));
  const perDay = (
    id: "getting_around" | "meals",
    label: string,
    note: string,
    per: CostBasis["per"],
    pick: (day: ExtrasEstimateOutput["days"][number]) => { min: number; max: number },
  ): ExtraEstimate => {
    const days = new Map<number, Money>();
    for (const day of out.days) {
      const amount = money(pick(day).min, pick(day).max);
      if (amount && dayNumbers.has(day.day) && !days.has(day.day)) days.set(day.day, amount);
    }
    const total = [...days.values()].reduce((sum, m) => ({ min: sum.min + m.min, max: sum.max + m.max }), {
      min: 0,
      max: 0,
    });
    const count = Math.max(1, days.size);
    return {
      id,
      label,
      note: note.trim(),
      basis: total.max > 0 ? { amount: { min: total.min / count, max: total.max / count }, currency, per, unit: "day" } : null,
      days: [...days].map(([dayNumber, amount]) => ({ dayNumber, amount })),
    };
  };

  const share = (value: number) =>
    hasChildren && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined;
  const cash = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined);
  const shares = out.child_shares;
  const fee = (
    id: "tips" | "entry" | "insurance" | "data",
    label: string,
    part: { counted: boolean; note: string; min: number; max: number },
    per: CostBasis["per"],
  ): ExtraEstimate => ({
    id,
    label,
    note: part.note.trim(),
    basis: basis(part.counted, part.min, part.max, per, "trip"),
    childShare: per === "person" && id !== "tips" ? share(shares[id]) : undefined,
  });

  const there = out.getting_there;
  const flying = /fl(y|igh)|飛行機|航空|フライト/i.test(there.label);
  const tax = out.tourist_tax;
  return [
    {
      id: "getting_there",
      label: there.label.trim() || "Getting there and back",
      note: there.note.trim(),
      basis: basis(there.counted, there.min, there.max, "person", "trip"),
      childShare: share(shares.getting_there),
    },
    {
      id: "stay",
      label: nights === 1 ? "Stay, 1 night" : `Stay, ${nights} nights`,
      note: out.stay.note.trim(),
      basis: nights > 0 ? basis(out.stay.counted, out.stay.min, out.stay.max, "group", "night") : null,
    },
    {
      id: "tourist_tax",
      label: "Tourist tax",
      note: tax.note.trim(),
      basis: nights > 0 ? basis(tax.counted, tax.min, tax.max, tax.per, "night") : null,
      childShare: tax.per === "person" ? share(shares.tourist_tax) : undefined,
    },
    {
      id: "transfers",
      label: flying ? "Airport transfers" : "Arrival and departure transfers",
      note: out.transfers.note.trim(),
      basis: basis(out.transfers.counted, out.transfers.min, out.transfers.max, "group", "trip"),
    },
    {
      ...perDay("getting_around", "Getting around", out.getting_around_note, "group", (d) => d.getting_around),
      cashShare: cash(out.cash.getting_around),
    },
    {
      ...perDay("meals", "Meals not in the plan", out.meals_note, "person", (d) => d.meals),
      childShare: share(shares.meals),
      cashShare: cash(out.cash.meals),
    },
    { ...fee("tips", "Tips", out.tips, "group"), cashShare: cash(out.cash.tips) },
    fee("entry", "Visa and entry fees", out.entry, "person"),
    fee("insurance", "Travel insurance", out.insurance, "person"),
    fee("data", "Mobile data (eSIM)", out.data, "person"),
  ];
}

/**
 * When only the plan changed, keeps the trip-level estimates as they were (so a chat edit doesn't
 * nudge the flight price), unless the new answer changes whether they count at all.
 */
function mergeEstimates(prev: TripExtras | null, fresh: ExtraEstimate[], keys: Keys): ExtraEstimate[] {
  if (!prev?.estimates || prev.tripKey !== keys.tripKey) return fresh;
  return fresh.map((estimate) => {
    if (estimate.id === "getting_around" || estimate.id === "meals") return estimate;
    const old = prev.estimates?.find((e) => e.id === estimate.id);
    return old && (old.basis === null) === (estimate.basis === null) ? old : estimate;
  });
}

/** Merges these top-level fields into trips.extra_costs in one statement, leaving the others as they are. */
export async function saveExtras(tripId: string, patch: TripExtras): Promise<void> {
  await db
    .update(trips)
    .set({ extraCosts: sql`coalesce(${trips.extraCosts}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
    .where(eq(trips.id, tripId));
}

/** Asks Claude for the trip costs the stops don't cover and saves them as the current estimates. */
export async function fillExtras(input: {
  trip: TripForExtras;
  profile: TravelerProfile;
  snapshot: ItinerarySnapshot;
  placesById: Record<string, PlaceInfo>;
  currency: string | null;
}): Promise<void> {
  const { trip, profile, snapshot } = input;
  const keys = extrasKeys(trip, profile, snapshot);
  const output = await estimateExtras({
    trip: {
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      travelers: trip.travelers,
      budget: trip.budget,
      brief: trip.brief,
      language: trip.language,
    },
    home: profile.homeAirport,
    dailyBudget: profile.dailyBudget,
    transport: profile.transport,
    passport: profile.passport,
    childAges: trip.childAges,
    currency: input.currency,
    snapshot,
    hops: stopHops(snapshot, input.placesById),
  });
  const estimates = mergeEstimates(trip.extraCosts, toEstimates(output, snapshot, trip.childAges.length > 0), keys);
  await saveExtras(trip.id, { ...keys, estimates, cashTip: output.cash.tip.trim() || undefined });
}
