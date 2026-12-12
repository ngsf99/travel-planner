// Pure spending maths: what's been spent against the estimate, and who owes whom. No I/O.

import {
  type ActivityCategory,
  type BudgetSummary,
  type CostBasis,
  type Expense,
  type ExpenseCategory,
  type ExtraKind,
  LIMIT_KEYS,
  type LimitCheck,
  type LimitKey,
  type Money,
  type Person,
  type SpendingSummary,
} from "@/lib/trips/types";

import { type BudgetWords, defaultName } from "./labels";
import type { Rates } from "./rates";

/** Everyone on the trip: adults p0, p1... (named, or "You" / "Traveller 2"), then children c0... */
export function tripPeople(travelers: number, childAges: number[], names: string[], words?: BudgetWords): Person[] {
  const kids = childAges.slice(0, travelers);
  const adults = Math.max(1, travelers - kids.length);
  return [
    ...Array.from({ length: adults }, (_, i) => ({
      id: `p${i}`,
      name: names[i]?.trim() || defaultName("adult", i, words),
      child: false,
    })),
    ...kids.map((age, i) => ({ id: `c${i}`, name: defaultName("child", i, words, age), child: true })),
  ];
}

const STOP_CATEGORY: Record<ActivityCategory, ExpenseCategory> = {
  food: "food",
  nightlife: "food",
  sight: "tickets",
  activity: "tickets",
  shopping: "shopping",
  transport: "transport",
  lodging: "stay",
  rest: "other",
  other: "other",
};

const COST_CATEGORY: Record<ExtraKind, ExpenseCategory> = {
  getting_there: "transport",
  transfers: "transport",
  getting_around: "transport",
  stay: "stay",
  tourist_tax: "stay",
  meals: "food",
  tips: "other",
  entry: "other",
  insurance: "other",
  data: "other",
  custom: "other",
};

const ZERO: Money = { min: 0, max: 0 };
const add = (a: Money, b: Money): Money => ({ min: a.min + b.min, max: a.max + b.max });

type Input = {
  budget: BudgetSummary;
  expenses: Expense[];
  people: Person[];
  rates: Rates | null;
  /** Each stop's category, for bookings of stops. */
  stopCategories: Record<string, ActivityCategory>;
  limits: Partial<Record<LimitKey, CostBasis>>;
};

/**
 * Spent so far (logged expenses plus what's paid on bookings) by day and by category against the
 * estimate, and each adult's balance with the fewest payments that settle everyone up.
 */
export function summarizeSpending({ budget, expenses, people, rates, stopCategories, limits }: Input): SpendingSummary | null {
  const currency = budget.currency;
  if (!currency) return null;
  const toMain = (amount: number, from: string): number | null => {
    if (from === currency) return amount;
    const rate = rates?.rates[from];
    return rate ? amount / rate : null;
  };
  const adults = people.filter((p) => !p.child).map((p) => p.id);
  const everyone = Object.fromEntries(adults.map((id) => [id, 1]));

  const byDay = new Map<number, number>();
  const byCategory = new Map<ExpenseCategory, number>();
  const paid = new Map<string, number>();
  const share = new Map<string, number>();
  const bump = <K>(map: Map<K, number>, key: K, value: number) => map.set(key, (map.get(key) ?? 0) + value);
  let spent = 0;
  let beforeTrip = 0;
  let unconverted = 0;

  /** Credits whoever paid and debits each person their weighted part. */
  const split = (amount: number, paidBy: string, shares: Record<string, number>) => {
    const weights = Object.entries(shares).filter(([, w]) => w > 0);
    const total = weights.reduce((sum, [, w]) => sum + w, 0);
    if (total <= 0) return;
    bump(paid, paidBy, amount);
    for (const [id, w] of weights) bump(share, id, (amount * w) / total);
  };

  for (const expense of expenses) {
    const amount = toMain(expense.amount, expense.currency);
    if (amount === null) {
      unconverted++;
      continue;
    }
    split(amount, expense.paidBy, expense.shares);
    if (expense.kind === "settlement") continue;
    spent += amount;
    bump(byCategory, expense.category, amount);
    if (expense.dayNumber === null) beforeTrip += amount;
    else bump(byDay, expense.dayNumber, amount);
  }

  // What's paid on bookings counts as spent ahead of the trip, split between the adults.
  for (const item of budget.payments.items) {
    if (item.paid <= 0) continue;
    const amount = toMain(item.paid, item.basis.currency);
    if (amount === null) {
      unconverted++;
      continue;
    }
    const id = item.itemKey.slice(5);
    const category =
      item.kind === "stop" ? STOP_CATEGORY[stopCategories[id] ?? "other"] : COST_CATEGORY[id as ExtraKind] ?? "other";
    spent += amount;
    beforeTrip += amount;
    bump(byCategory, category, amount);
    split(amount, item.paidBy ?? "p0", everyone);
  }

  // The estimate per category: stops by type plus the trip costs (the buffer is left out).
  const estimates = new Map<ExpenseCategory, Money>();
  const addEstimate = (category: ExpenseCategory, m: Money) => estimates.set(category, add(estimates.get(category) ?? ZERO, m));
  for (const { category, total } of budget.byCategory) addEstimate(STOP_CATEGORY[category], total);
  for (const line of budget.extras) if (line.total) addEstimate(COST_CATEGORY[line.kind], line.total);
  if (budget.cardFee) addEstimate("other", budget.cardFee.total);

  // Balances: positive means they're owed money. Anyone no longer on the trip still shows.
  const ids = [...new Set([...adults, ...paid.keys(), ...share.keys()])];
  const balances = ids.map((personId) => {
    const p = paid.get(personId) ?? 0;
    const s = share.get(personId) ?? 0;
    return { personId, paid: p, share: s, balance: p - s };
  });

  const days = budget.byDay.map(({ dayNumber, perPerson }) => ({
    dayNumber,
    spent: byDay.get(dayNumber) ?? 0,
    estimate: { min: perPerson.min * budget.travelers, max: perPerson.max * budget.travelers },
  }));
  const categories = (["food", "transport", "tickets", "shopping", "stay", "other"] as const).map((category) => ({
    category,
    spent: byCategory.get(category) ?? 0,
    estimate: estimates.get(category) ?? ZERO,
  }));

  // Limits, in the trip currency for the whole group.
  const checks: LimitCheck[] = [];
  const dayLimits: Record<number, "may" | "over"> = {};
  for (const key of LIMIT_KEYS) {
    const basis = limits[key];
    if (!basis) continue;
    const amount = toMain(basis.amount.max, basis.currency);
    if (amount === null) continue;
    const perUnit = amount * (basis.per === "person" ? budget.travelers : 1);
    if (key === "daily") {
      const overDays = days.filter((d) => d.estimate.max > perUnit);
      for (const d of overDays) dayLimits[d.dayNumber] = d.estimate.min > perUnit ? "over" : "may";
      const spentDays = days.filter((d) => d.spent > perUnit);
      for (const d of spentDays) dayLimits[d.dayNumber] = "over";
      checks.push({
        key,
        basis,
        limit: perUnit,
        estimate: {
          level: overDays.some((d) => d.estimate.min > perUnit) ? "over" : overDays.length ? "may" : "ok",
          overBy: Math.max(0, ...overDays.map((d) => d.estimate.max - perUnit)),
          days: overDays.map((d) => d.dayNumber),
        },
        spent: {
          level: spentDays.length ? "over" : "ok",
          amount: Math.max(0, ...days.map((d) => d.spent)),
          days: spentDays.map((d) => d.dayNumber),
        },
      });
    } else {
      const total = perUnit * (basis.unit === "day" ? days.length : 1);
      const entry = categories.find((c) => c.category === key)!;
      checks.push({
        key,
        basis,
        limit: total,
        estimate: {
          level: entry.estimate.min > total ? "over" : entry.estimate.max > total ? "may" : "ok",
          overBy: Math.max(0, entry.estimate.max - total),
          days: [],
        },
        spent: { level: entry.spent > total ? "over" : "ok", amount: entry.spent, days: [] },
      });
    }
  }

  return {
    currency,
    people,
    expenses,
    spent,
    byDay: days,
    beforeTrip,
    byCategory: categories.filter((entry) => entry.spent > 0 || entry.estimate.max > 0 || limits[entry.category]),
    balances,
    transfers: settleUp(balances),
    unconverted,
    limits: checks,
    dayLimits,
  };
}

/** Greedy: the biggest debtor pays the biggest creditor until everyone's square. */
function settleUp(balances: { personId: string; balance: number }[]): SpendingSummary["transfers"] {
  const scale = Math.max(1, ...balances.map((b) => Math.abs(b.balance)));
  const tiny = scale * 1e-6;
  const owed = balances.filter((b) => b.balance > tiny).map((b) => ({ ...b }));
  const owing = balances.filter((b) => b.balance < -tiny).map((b) => ({ ...b, balance: -b.balance }));
  const transfers: SpendingSummary["transfers"] = [];
  owed.sort((a, b) => b.balance - a.balance);
  owing.sort((a, b) => b.balance - a.balance);
  let i = 0;
  let j = 0;
  while (i < owing.length && j < owed.length) {
    const amount = Math.min(owing[i].balance, owed[j].balance);
    transfers.push({ from: owing[i].personId, to: owed[j].personId, amount });
    owing[i].balance -= amount;
    owed[j].balance -= amount;
    if (owing[i].balance <= tiny) i++;
    if (owed[j].balance <= tiny) j++;
  }
  return transfers;
}
