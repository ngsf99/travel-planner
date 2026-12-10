// Pure budget maths: no I/O, so it's easy to reason about and test.

import type {
  ActivityCategory,
  Booking,
  BudgetSummary,
  CostBasis,
  ExtraLine,
  ItinerarySnapshot,
  Money,
  ParsedCost,
  PaymentItem,
  TripExtras,
} from "@/lib/trips/types";

import { type BudgetWords, estimateLabel } from "./labels";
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
  bookings: Booking[];
  /** Today, YYYY-MM-DD, for overdue payments. */
  today: string;
  /** Labels in the page's language; English when left out (prompts). */
  words?: BudgetWords;
};

const ZERO: Money = { min: 0, max: 0 };
const add = (a: Money, b: Money): Money => ({ min: a.min + b.min, max: a.max + b.max });
const times = (m: Money, n: number): Money => ({ min: m.min * n, max: m.max * n });
const divide = (m: Money, n: number): Money => ({ min: m.min / n, max: m.max / n });
const exact = (n: number): Money => ({ min: n, max: n });

/** Kinds of trip cost spent day to day rather than booked. */
const DAY_TO_DAY = new Set(["getting_around", "meals", "tips"]);

/** The estimates with the traveler's overrides and bookings applied, then the traveler's own items. */
function resolveLines(
  extras: TripExtras | null,
  bookings: Map<string, Booking>,
  words?: BudgetWords,
): Omit<ExtraLine, "total">[] {
  const lines: Omit<ExtraLine, "total">[] = [];
  for (const estimate of extras?.estimates ?? []) {
    const booking = bookings.get(`cost:${estimate.id}`);
    const override = extras?.overrides?.[estimate.id];
    const line = {
      id: estimate.id,
      kind: estimate.id,
      label: estimateLabel(estimate, words),
      note: estimate.note || null,
      estimate,
    };
    if (booking) lines.push({ ...line, basis: booking.basis, source: "booked", off: false });
    else if (override) lines.push({ ...line, basis: override.basis, source: "you", off: override.basis === null });
    else lines.push({ ...line, basis: estimate.basis, source: "estimate", off: false });
  }
  for (const item of extras?.items ?? []) {
    const booking = bookings.get(`cost:${item.id}`);
    lines.push({
      id: item.id,
      kind: "custom",
      label: item.label,
      note: null,
      basis: booking?.basis ?? item.basis,
      source: booking ? "booked" : "you",
      off: false,
      estimate: null,
    });
  }
  return lines;
}

/**
 * Adds up the whole trip in the trip currency: the stops (per-person prices times travelers,
 * shared prices once, children at their own prices), the trip costs outside the stops (estimated,
 * the traveler's own, or booked), card fees on foreign spending, and a buffer on top. Amounts in
 * other currencies are converted when a rate is available; stops and lines that can't be
 * converted are left out and counted, rather than skewing the total. Also works out the
 * payments (booked, paid, due when) and the cash to bring.
 */
export function summarizeBudget(input: Input): BudgetSummary {
  const { snapshot, parsed, currency, rates } = input;
  const travelers = Math.max(1, input.travelers);
  const childAges = input.childAges.slice(0, travelers);
  const adults = travelers - childAges.length;
  const dayCount = snapshot.days.length;
  const nights = Math.max(0, dayCount - 1);
  const guesses = input.extras?.stopEstimates?.stops ?? {};
  const bookings = new Map(input.bookings.map((b) => [b.itemKey, b]));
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
  /** A booking's whole amount in its own currency (everyone, every night or day it covers). */
  const bookingTotal = (basis: CostBasis) =>
    basis.amount.max *
    (basis.per === "person" ? travelers : 1) *
    (basis.unit === "night" ? nights : basis.unit === "day" ? dayCount : 1);

  const dayToDay = new Map<number, Money>();
  const cashByDay = new Map<number, Money>();
  const addTo = (map: Map<number, Money>, dayNumber: number, m: Money) =>
    map.set(dayNumber, add(map.get(dayNumber) ?? ZERO, m));
  const cashStops: string[] = [];

  // Stops
  let stops: Money = ZERO;
  const stopsByDay = new Map<number, Money>();
  const byCategory = new Map<ActivityCategory, Money>();
  const stopGuesses: BudgetSummary["stopGuesses"] = {};
  const stopDay = new Map<string, number>();
  const stopTotals: Record<string, Money> = {};
  let priced = 0;
  let free = 0;
  let unpriced = 0;
  let estimated = 0;

  for (const day of snapshot.days) {
    let dayTotal: Money = ZERO;
    for (const activity of day.activities) {
      stopDay.set(activity.id, day.dayNumber);
      const guess = guesses[activity.id];
      const booking = bookings.get(`stop:${activity.id}`);
      const paysCash = booking?.method ? booking.method === "cash" : guess?.payment === "cash";

      if (booking) {
        // The booked price, whatever the plan said; its cash is worked out with the payments.
        const amount = convert(exact(bookingTotal(booking.basis)), booking.basis.currency);
        if (!amount) {
          unpriced++;
          continue;
        }
        if (paysCash) cashStops.push(activity.id);
        priced++;
        const total = spend(amount, booking.basis.currency);
        stopTotals[activity.id] = total;
        dayTotal = add(dayTotal, total);
        byCategory.set(activity.category, add(byCategory.get(activity.category) ?? ZERO, total));
        continue;
      }

      const text = activity.costEstimate?.trim();
      const cost = text ? parsed.get(text) : undefined;
      if (text && !cost) continue; // not read yet
      if (cost?.free) {
        free++;
        continue;
      }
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
      stopTotals[activity.id] = stop;
      if (paysCash) {
        cashStops.push(activity.id);
        addTo(cashByDay, day.dayNumber, stop);
      }
      addTo(dayToDay, day.dayNumber, stop);
      dayTotal = add(dayTotal, stop);
      byCategory.set(activity.category, add(byCategory.get(activity.category) ?? ZERO, stop));
    }
    stops = add(stops, dayTotal);
    stopsByDay.set(day.dayNumber, dayTotal);
  }

  // Bookings for stops no longer in the plan: the money is still spent, so it still counts.
  for (const booking of input.bookings) {
    if (!booking.itemKey.startsWith("stop:") || stopDay.has(booking.itemKey.slice(5))) continue;
    const amount = convert(exact(bookingTotal(booking.basis)), booking.basis.currency);
    if (amount) stops = add(stops, spend(amount, booking.basis.currency));
  }

  // Trip costs outside the stops
  const extraByDay = new Map<number, Money>();
  const notBooked: BudgetSummary["payments"]["notBooked"] = [];
  let tipsCash: Money = ZERO;

  const extras: ExtraLine[] = resolveLines(currency ? input.extras : null, bookings, input.words).map((line) => {
    const { basis } = line;
    if (line.off || !basis) return { ...line, total: null };
    const booked = line.source === "booked";
    const cashShare = booked ? 0 : (line.estimate?.cashShare ?? 0);
    // Children count at Claude's share of the adult amount while the estimate is the one used.
    const childShare = line.source === "estimate" ? (line.estimate?.childShare ?? 1) : 1;
    const party = basis.per === "person" ? adults + childAges.length * childShare : 1;

    const perDayOf = (dayNumber: number, group: Money) => {
      addTo(extraByDay, dayNumber, group);
      if (!booked) addTo(dayToDay, dayNumber, group);
      if (cashShare > 0) addTo(cashByDay, dayNumber, times(group, cashShare));
    };

    let total: Money;
    // Claude's per-day amounts, used only while the estimate is the one counted.
    const days = line.source === "estimate" ? line.estimate?.days : undefined;
    if (days?.length) {
      total = ZERO;
      for (const day of days) {
        const amount = convert(day.amount, basis.currency);
        if (!amount) return { ...line, total: null };
        const group = times(amount, party);
        perDayOf(day.dayNumber, group);
        total = add(total, group);
      }
    } else {
      const amount = convert(basis.amount, basis.currency);
      if (!amount) return { ...line, total: null };
      const each = times(amount, party);
      if (basis.unit === "day") {
        for (const day of snapshot.days) perDayOf(day.dayNumber, each);
        total = times(each, dayCount);
      } else {
        total = basis.unit === "night" ? times(each, nights) : each;
      }
    }
    if (line.kind === "tips" && cashShare > 0) tipsCash = add(tipsCash, times(total, cashShare));
    if (!booked && !DAY_TO_DAY.has(line.kind) && basis.unit !== "day") {
      notBooked.push({ key: `cost:${line.id}`, label: line.label, total });
    }
    return { ...line, total: spend(total, basis.currency) };
  });
  // Tips are spread over the days for cash.
  if (tipsCash.max > 0 && dayCount > 0) {
    for (const day of snapshot.days) addTo(cashByDay, day.dayNumber, divide(tipsCash, dayCount));
  }

  const spent = extras.reduce((sum, line) => (line.total ? add(sum, line.total) : sum), stops);
  const feePercent = Math.min(10, Math.max(0, input.cardFeePercent || 0));
  const cardFee = currency && foreign.max > 0 ? { percent: feePercent, foreign, total: times(foreign, feePercent / 100) } : null;
  const beforeBuffer = add(spent, cardFee?.total ?? ZERO);
  const percent = Math.min(100, Math.max(0, input.extras?.bufferPercent ?? 0));
  const buffer = { percent, total: times(beforeBuffer, percent / 100) };
  const total = add(beforeBuffer, buffer.total);

  // Payments
  const firstDay = snapshot.days[0]?.dayNumber ?? null;
  const dayOfDate = (date: string | null) => snapshot.days.find((d) => d.date === date)?.dayNumber ?? null;
  let bookedSum = 0;
  let paidSum = 0;
  const items: PaymentItem[] = input.bookings.map((booking) => {
    const kind = booking.itemKey.startsWith("stop:") ? "stop" : "cost";
    const all = bookingTotal(booking.basis);
    const paid = booking.paidStatus === "full" ? all : booking.paidStatus === "part" ? Math.min(all, booking.paidAmount) : 0;
    const remaining = Math.max(0, all - paid);
    const removed = kind === "stop" && !stopDay.has(booking.itemKey.slice(5));
    const onArrival = booking.payAt === "at_checkin" || booking.payAt === "on_arrival" ? firstDay : null;
    const dayNumber =
      (kind === "stop" ? stopDay.get(booking.itemKey.slice(5)) : undefined) ?? dayOfDate(booking.dueDate) ?? onArrival;
    bookedSum += toMain(all, booking.basis.currency) ?? 0;
    paidSum += toMain(paid, booking.basis.currency) ?? 0;
    // Cash still to hand over during the trip.
    if (remaining > 0 && booking.method === "cash" && booking.payAt !== "online") {
      const cash = convert(exact(remaining), booking.basis.currency);
      if (cash) addTo(cashByDay, dayNumber ?? firstDay ?? 1, cash);
    }
    return {
      ...booking,
      kind,
      dayNumber,
      total: all,
      paid,
      remaining,
      status: remaining <= 0 ? "paid" : booking.dueDate && booking.dueDate < input.today ? "overdue" : "due",
      removed,
    };
  });

  const homeRate = input.homeCurrency !== currency ? rates?.rates[input.homeCurrency] : undefined;
  const target = input.target
    ? { ...input.target, inTripCurrency: currency ? toMain(input.target.amount, input.target.currency) : null }
    : null;
  const byDayOf = (map: Map<number, Money>) =>
    snapshot.days.map((day) => ({ dayNumber: day.dayNumber, total: map.get(day.dayNumber) ?? ZERO }));
  const cashDays = byDayOf(cashByDay);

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
    stopTotals,
    stopsPending: input.stopsPending,
    payments: {
      booked: bookedSum,
      paid: paidSum,
      toPay: { min: Math.max(0, total.min - paidSum), max: Math.max(0, total.max - paidSum) },
      items: items.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")),
      notBooked,
      dayToDay: byDayOf(dayToDay),
    },
    cash: {
      total: cashDays.reduce((sum, day) => add(sum, day.total), ZERO),
      byDay: cashDays,
      tip: input.extras?.cashTip ?? null,
      stops: cashStops,
    },
  };
}
