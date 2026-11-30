// Pure budget maths: no I/O, so it's easy to reason about and test.

import type { ActivityCategory, BudgetSummary, ItinerarySnapshot, Money, ParsedCost } from "@/lib/trips/types";

import type { Rates } from "./rates";

/** The currency most of the plan's prices are in. */
export function mainCurrency(parsed: Iterable<ParsedCost>): string | null {
  const counts = new Map<string, number>();
  for (const cost of parsed) for (const part of cost.parts) counts.set(part.currency, (counts.get(part.currency) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

type Input = {
  snapshot: ItinerarySnapshot;
  parsed: Map<string, ParsedCost>;
  pending: number;
  travelers: number;
  currency: string | null;
  rates: Rates | null;
  homeCurrency: string;
  target: { amount: number; currency: string } | null;
};

const add = (a: Money, b: Money): Money => ({ min: a.min + b.min, max: a.max + b.max });
const divide = (m: Money, n: number): Money => ({ min: m.min / n, max: m.max / n });

/**
 * Adds up the stops' costs in the trip currency: per-person prices times travelers, shared
 * prices once. Prices in other currencies are converted when a rate is available; stops that
 * can't be converted count as unpriced rather than skewing the total.
 */
export function summarizeBudget(input: Input): BudgetSummary {
  const { snapshot, parsed, currency, rates } = input;
  const travelers = Math.max(1, input.travelers);
  const toMain = (amount: number, from: string): number | null => {
    if (from === currency) return amount;
    const rate = rates?.rates[from];
    return rate ? amount / rate : null;
  };

  let total: Money = { min: 0, max: 0 };
  const byDay: BudgetSummary["byDay"] = [];
  const byCategory = new Map<ActivityCategory, Money>();
  let priced = 0;
  let free = 0;
  let unpriced = 0;

  for (const day of snapshot.days) {
    let dayTotal: Money = { min: 0, max: 0 };
    for (const activity of day.activities) {
      const cost = activity.costEstimate ? parsed.get(activity.costEstimate.trim()) : undefined;
      if (!cost) continue; // no cost note, or not read yet
      if (cost.free) {
        free++;
        continue;
      }
      let stop: Money | null = cost.parts.length ? { min: 0, max: 0 } : null;
      for (const part of cost.parts) {
        const min = toMain(part.min, part.currency);
        const max = toMain(part.max, part.currency);
        if (min === null || max === null || !stop) {
          stop = null;
          break;
        }
        const times = part.per === "person" ? travelers : 1;
        stop = add(stop, { min: min * times, max: max * times });
      }
      if (!stop) {
        unpriced++;
        continue;
      }
      priced++;
      dayTotal = add(dayTotal, stop);
      byCategory.set(activity.category, add(byCategory.get(activity.category) ?? { min: 0, max: 0 }, stop));
    }
    total = add(total, dayTotal);
    byDay.push({ dayNumber: day.dayNumber, perPerson: divide(dayTotal, travelers) });
  }

  const homeRate = input.homeCurrency !== currency ? rates?.rates[input.homeCurrency] : undefined;
  const target = input.target
    ? { ...input.target, inTripCurrency: currency ? toMain(input.target.amount, input.target.currency) : null }
    : null;

  return {
    currency,
    travelers,
    total,
    perPerson: divide(total, travelers),
    byDay,
    byCategory: [...byCategory]
      .map(([category, money]) => ({ category, total: money }))
      .filter((entry) => entry.total.max > 0)
      .sort((a, b) => b.total.max - a.total.max),
    priced,
    free,
    unpriced,
    pending: input.pending,
    home: homeRate ? { currency: input.homeCurrency, rate: homeRate } : null,
    target,
    ratesDate: rates?.date ?? null,
  };
}
