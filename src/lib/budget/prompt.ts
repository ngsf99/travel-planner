// The trip's budget as plain text for the planner and the trip assistant (the <budget> block).

import { formatMoneyExact, formatMoneyRange } from "@/lib/money";
import type { BudgetSummary, CostBasis, ItinerarySnapshot, LimitKey, SpendingSummary } from "@/lib/trips/types";

const LIMIT_NAME: Record<LimitKey, string> = {
  daily: "Daily total",
  food: "Food and drink",
  transport: "Transport",
  tickets: "Tickets and activities",
  shopping: "Shopping",
  stay: "Accommodation",
  other: "Other",
};

function describeLimit(basis: CostBasis): string {
  const who = basis.per === "person" ? " per person" : " for everyone";
  const when = basis.unit === "day" ? " a day" : basis.unit === "night" ? " a night" : " for the trip";
  return `${formatMoneyExact(basis.amount.max, basis.currency)}${who}${when}`;
}

/** For planning a new trip: only the budget and limits the traveler gave. */
export function planningBudget(input: {
  amount: number | null;
  currency: string | null;
  travelers: number;
  limits?: Partial<Record<LimitKey, CostBasis>>;
}): string | null {
  const lines: string[] = [];
  if (input.amount && input.currency) {
    lines.push(
      `Trip budget: ${formatMoneyExact(input.amount, input.currency)} for all ${input.travelers} traveler${input.travelers === 1 ? "" : "s"}, for the whole trip, including accommodation, getting there and back, and daily costs such as meals and local transport. Leave room for those when choosing stops and meals.`,
    );
  }
  for (const [key, basis] of Object.entries(input.limits ?? {})) {
    if (basis) lines.push(`Limit: ${LIMIT_NAME[key as LimitKey]} ${describeLimit(basis)}`);
  }
  return lines.length ? lines.join("\n") : null;
}

/** For editing: the budget, the current estimate and what's in it, the limits, and the priciest stops. */
export function editingBudget(budget: BudgetSummary, spending: SpendingSummary | null, snapshot: ItinerarySnapshot): string | null {
  const currency = budget.currency;
  if (!currency) return null;
  const range = (m: { min: number; max: number }) => `≈ ${formatMoneyRange(m, currency)}`;
  const lines: string[] = [`All amounts are for the whole group of ${budget.travelers}, in ${currency}.`];

  if (budget.target) {
    const inTrip = budget.target.inTripCurrency;
    lines.push(
      `Trip budget: ${formatMoneyExact(budget.target.amount, budget.target.currency)}${
        inTrip !== null && budget.target.currency !== currency ? ` (≈ ${formatMoneyExact(Math.round(inTrip), currency)})` : ""
      } for the whole trip.`,
    );
  }
  lines.push(`Current estimate for the whole trip: ${range(budget.total)}.`);
  const parts = [
    `stops in the plan ${range(budget.stops)}`,
    ...budget.extras.filter((l) => l.total).map((l) => `${l.label.toLowerCase()} ${range(l.total!)}`),
  ];
  lines.push(`It's made of: ${parts.join("; ")}.`);
  if (budget.target?.inTripCurrency != null) {
    const room = budget.target.inTripCurrency - budget.total.max;
    lines.push(
      room >= 0
        ? `Room left at the high end of the estimate: ≈ ${formatMoneyExact(Math.round(room), currency)}.`
        : `The estimate's high end is ≈ ${formatMoneyExact(Math.round(-room), currency)} over the budget.`,
    );
  }

  for (const check of spending?.limits ?? []) {
    const status =
      check.estimate.level === "ok"
        ? "within it"
        : check.key === "daily"
          ? `day${check.estimate.days.length === 1 ? "" : "s"} ${check.estimate.days.join(", ")} ${check.estimate.level === "over" ? "over" : "may go over"}, by up to ${formatMoneyExact(Math.round(check.estimate.overBy), currency)}`
          : `${check.estimate.level === "over" ? "over" : "may go over"} by up to ${formatMoneyExact(Math.round(check.estimate.overBy), currency)}`;
    lines.push(`Limit: ${LIMIT_NAME[check.key]} ${describeLimit(check.basis)}; the plan is ${status}.`);
  }

  const dayOf = new Map(snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, { day: d.dayNumber, title: a.title }])));
  const priciest = Object.entries(budget.stopTotals)
    .filter(([id]) => dayOf.has(id))
    .sort((a, b) => b[1].max - a[1].max)
    .slice(0, 8)
    .map(([id, money]) => `${dayOf.get(id)!.title} (day ${dayOf.get(id)!.day}) ${range(money)}`);
  if (priciest.length) lines.push(`Most expensive stops: ${priciest.join("; ")}.`);

  return lines.join("\n");
}
