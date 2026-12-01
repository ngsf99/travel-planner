// Pure budget maths: no I/O, so it's easy to reason about and test.

import type {
  ActivityCategory,
  BudgetSummary,
  ExtraLine,
  ItinerarySnapshot,
  Money,
  ParsedCost,
  TripExtras,
} from "@/lib/trips/types";

import type { Rates } from "./rates";

/** The currency most of the plan's prices are in, else the trip costs' currency. */
export function mainCurrency(parsed: Iterable<ParsedCost>, extras: TripExtras | null): string | null {
  const counts = new Map<string, number>();
  for (const cost of parsed) for (const part of cost.parts) counts.set(part.currency, (counts.get(part.currency) ?? 0) + 1);
  const fromStops = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (fromStops) return fromStops;
  const fromExtras = [...(extras?.estimates ?? []), ...(extras?.items ?? [])].find((e) => e.basis)?.basis?.currency;
  return fromExtras ?? null;
}

type Input = {
  snapshot: ItinerarySnapshot;
  parsed: Map<string, ParsedCost>;
  pending: number;
  travelers: number;
  /** Ages of the children among the travelers. */
  childAges: number[];
  currency: string | null;
  rates: Rates | null;
  homeCurrency: string;
  /** The card's fee on spending in other currencies, in percent. */
  cardFeePercent: number;
  target: { amount: number; currency: string } | null;
  extras: TripExtras | null;
  extrasPending: boolean;
  stopsPending: boolean;
};

const ZERO: Money = { min: 0, max: 0 };
const add = (a: Money, b: Money): Money => ({ min: a.min + b.min, max: a.max + b.max });
const times = (m: Money, n: number): Money => ({ min: m.min * n, max: m.max * n });
const divide = (m: Money, n: number): Money => ({ min: m.min / n, max: m.max / n });

/** The estimates with the traveler's overrides applied, then the traveler's own items. */
function resolveLines(extras: TripExtras | null): Omit<ExtraLine, "total">[] {
  const lines: Omit<ExtraLine, "total">[] = [];
  for (const estimate of extras?.estimates ?? []) {
    const override = extras?.overrides?.[estimate.id];
    lines.push(
      override
        ? {
            id: estimate.id,
            kind: estimate.id,
            label: estimate.label,
            note: estimate.note || null,
            basis: override.basis,
            source: "you",
            off: override.basis === null,
            estimate,
          }
        : {
            id: estimate.id,
            kind: estimate.id,
            label: estimate.label,
            note: estimate.note || null,
            basis: estimate.basis,
            source: "estimate",
            off: false,
            estimate,
          },
    );
  }
  for (const item of extras?.items ?? []) {
    lines.push({
      id: item.id,
      kind: "custom",
      label: item.label,
      note: null,
      basis: item.basis,
      source: "you",
      off: false,
      estimate: null,
    });
  }
  return lines;
}

/**
 * Adds up the whole trip in the trip currency: the stops (per-person prices times travelers,
 * shared prices once), the trip costs outside the stops (estimated or the traveler's own), and a
 * buffer on top. Amounts in other currencies are converted when a rate is available; stops and
 * lines that can't be converted are left out and counted, rather than skewing the total.
 */
export function summarizeBudget(input: Input): BudgetSummary {
  const { snapshot, parsed, currency, rates } = input;
  const travelers = Math.max(1, input.travelers);
  const childAges = input.childAges.slice(0, travelers);
  const adults = travelers - childAges.length;
  const nights = Math.max(0, snapshot.days.length - 1);
  const guesses = input.extras?.stopEstimates?.stops ?? {};
  const toMain = (amount: number, from: string): number | null => {
    if (from === currency) return amount;
    const rate = rates?.rates[from];
    return rate ? amount / rate : null;
  };
  const convert = (m: Money, from: string): Money | null => {
    const min = toMain(m.min, from);
    const max = toMain(m.max, from);
    return min === null || max === null ? null : { min, max };
  };
  // What's paid in a currency other than the home one, for card fees.
  let foreign: Money = ZERO;
  const spend = (m: Money, from: string): Money => {
    if (from !== input.homeCurrency) foreign = add(foreign, m);
    return m;
  };

  // Stops
  let stops: Money = ZERO;
  const stopsByDay = new Map<number, Money>();
  const byCategory = new Map<ActivityCategory, Money>();
  const stopGuesses: BudgetSummary["stopGuesses"] = {};
  let priced = 0;
  let free = 0;
  let unpriced = 0;
  let estimated = 0;

  for (const day of snapshot.days) {
    let dayTotal: Money = ZERO;
    for (const activity of day.activities) {
      const text = activity.costEstimate?.trim();
      const cost = text ? parsed.get(text) : undefined;
      if (text && !cost) continue; // not read yet
      if (cost?.free) {
        free++;
        continue;
      }
      const guess = guesses[activity.id];
      let parts = cost?.parts ?? [];
      let isGuess = false;
      if (parts.length === 0 && guess?.adult) {
        stopGuesses[activity.id] = { ...guess.adult, currency: guess.currency };
        if (guess.adult.max === 0) {
          free++;
          continue;
        }
        parts = [{ ...guess.adult, currency: guess.currency }];
        isGuess = true;
      }
      if (parts.length === 0) {
        if (text) unpriced++; // a note with no amount; stops without any note aren't counted
        continue;
      }

      // Children pay their own price for per-person parts when Claude gave one for each child.
      const kids = guess?.children?.length === childAges.length && childAges.length > 0 ? guess.children : null;
      let stop: Money | null = ZERO;
      for (const part of parts) {
        const amount = convert({ min: part.min, max: part.max }, part.currency);
        if (!amount || !stop) {
          stop = null;
          break;
        }
        const people = part.per === "group" ? 1 : kids ? adults : travelers;
        stop = add(stop, spend(times(amount, people), part.currency));
      }
      if (stop && kids && parts.some((part) => part.per === "person")) {
        for (const kid of kids) {
          const amount = convert(kid, guess!.currency);
          stop = amount && stop ? add(stop, spend(amount, guess!.currency)) : null;
        }
      }
      if (!stop) {
        unpriced++;
        continue;
      }
      if (isGuess) estimated++;
      else priced++;
      dayTotal = add(dayTotal, stop);
      byCategory.set(activity.category, add(byCategory.get(activity.category) ?? ZERO, stop));
    }
    stops = add(stops, dayTotal);
    stopsByDay.set(day.dayNumber, dayTotal);
  }

  // Trip costs outside the stops
  const extraByDay = new Map<number, Money>();
  const addToDay = (dayNumber: number, m: Money) => extraByDay.set(dayNumber, add(extraByDay.get(dayNumber) ?? ZERO, m));

  const extras: ExtraLine[] = resolveLines(currency ? input.extras : null).map((line) => {
    const { basis } = line;
    if (line.off || !basis) return { ...line, total: null };
    // Children count at Claude's share of the adult amount while the estimate is the one used.
    const childShare = line.source === "estimate" ? (line.estimate?.childShare ?? 1) : 1;
    const party = basis.per === "person" ? adults + childAges.length * childShare : 1;
    // Claude's per-day amounts, used only while the estimate is the one counted.
    const days = line.source === "estimate" ? line.estimate?.days : undefined;
    if (days?.length) {
      let total: Money = ZERO;
      for (const day of days) {
        const amount = convert(day.amount, basis.currency);
        if (!amount) return { ...line, total: null };
        const group = times(amount, party);
        addToDay(day.dayNumber, group);
        total = add(total, group);
      }
      return { ...line, total: spend(total, basis.currency) };
    }
    const amount = convert(basis.amount, basis.currency);
    if (!amount) return { ...line, total: null };
    const each = times(amount, party);
    if (basis.unit === "day") {
      for (const day of snapshot.days) addToDay(day.dayNumber, each);
      return { ...line, total: spend(times(each, snapshot.days.length), basis.currency) };
    }
    return { ...line, total: spend(basis.unit === "night" ? times(each, nights) : each, basis.currency) };
  });

  const spent = extras.reduce((sum, line) => (line.total ? add(sum, line.total) : sum), stops);
  const feePercent = Math.min(10, Math.max(0, input.cardFeePercent || 0));
  const cardFee = currency && foreign.max > 0 ? { percent: feePercent, foreign, total: times(foreign, feePercent / 100) } : null;
  const beforeBuffer = add(spent, cardFee?.total ?? ZERO);
  const percent = Math.min(100, Math.max(0, input.extras?.bufferPercent ?? 0));
  const buffer = { percent, total: times(beforeBuffer, percent / 100) };
  const total = add(beforeBuffer, buffer.total);

  const homeRate = input.homeCurrency !== currency ? rates?.rates[input.homeCurrency] : undefined;
  const target = input.target
    ? { ...input.target, inTripCurrency: currency ? toMain(input.target.amount, input.target.currency) : null }
    : null;

  return {
    currency,
    travelers,
    total,
    perPerson: divide(total, travelers),
    stops,
    extras,
    buffer,
    byDay: snapshot.days.map((day) => ({
      dayNumber: day.dayNumber,
      perPerson: divide(add(stopsByDay.get(day.dayNumber) ?? ZERO, extraByDay.get(day.dayNumber) ?? ZERO), travelers),
    })),
    byCategory: [...byCategory]
      .map(([category, money]) => ({ category, total: money }))
      .filter((entry) => entry.total.max > 0)
      .sort((a, b) => b.total.max - a.total.max),
    priced,
    free,
    unpriced,
    pending: input.pending,
    extrasPending: input.extrasPending,
    nights,
    home: homeRate ? { currency: input.homeCurrency, rate: homeRate } : null,
    target,
    ratesDate: rates?.date ?? null,
    childAges,
    cardFee,
    estimated,
    stopGuesses,
    stopsPending: input.stopsPending,
  };
}
