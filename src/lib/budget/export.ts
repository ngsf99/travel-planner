// The budget as a spreadsheet (CSV): estimate, per day, bookings, spending and settle-up.

import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import type { BudgetSummary, ItinerarySnapshot, SpendingSummary } from "@/lib/trips/types";

type Cell = string | number | null | undefined;

const cell = (value: Cell) => {
  if (value === null || value === undefined) return "";
  const text = typeof value === "number" ? String(Math.round(value * 100) / 100) : value;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function budgetCsv(input: {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  budget: BudgetSummary;
  spending: SpendingSummary | null;
  snapshot: ItinerarySnapshot;
  /** The page's language, for headings and labels (numbers and dates stay plain). */
  t: Dictionary;
}): string {
  const { budget, spending, t } = input;
  const w = t.trip.budget.csv;
  const src = w.source;
  const currency = budget.currency ?? "";
  const rows: Cell[][] = [];
  const blank = () => rows.push([]);
  const name = (id: string) => spending?.people.find((p) => p.id === id)?.name ?? id;
  const stopTitle = new Map(input.snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.title])));

  rows.push(
    [w.trip, input.title],
    [w.destination, input.destination],
    [w.dates, fmt(w.datesValue, { start: input.startDate, end: input.endDate })],
  );
  rows.push([w.travelers, budget.travelers], [w.currency, currency]);
  if (budget.target) rows.push([w.yourBudget, budget.target.amount, budget.target.currency]);
  blank();

  rows.push([w.estimate], w.estimateHead);
  rows.push([
    w.stops,
    fmt(w.stopsDetail, { priced: budget.priced, estimated: budget.estimated, free: budget.free }),
    budget.stops.min,
    budget.stops.max,
    src.plan,
  ]);
  for (const line of budget.extras) {
    rows.push([
      line.label,
      line.note ?? "",
      line.total?.min ?? null,
      line.total?.max ?? null,
      line.off ? src.off : line.total ? src[line.source] : src.off,
    ]);
  }
  if (budget.cardFee && budget.cardFee.percent > 0) {
    rows.push([
      w.cardFees,
      fmt(w.cardFeesDetail, { percent: budget.cardFee.percent }),
      budget.cardFee.total.min,
      budget.cardFee.total.max,
      src.card,
    ]);
  }
  if (budget.buffer.percent > 0) {
    rows.push([w.buffer, `${budget.buffer.percent}%`, budget.buffer.total.min, budget.buffer.total.max, src.you]);
  }
  rows.push([w.total, "", budget.total.min, budget.total.max, ""], [w.perPerson, "", budget.perPerson.min, budget.perPerson.max, ""]);
  blank();

  rows.push([w.perDay], w.perDayHead);
  for (const day of budget.byDay) {
    const date = input.snapshot.days.find((d) => d.dayNumber === day.dayNumber)?.date ?? "";
    const spent = spending?.byDay.find((d) => d.dayNumber === day.dayNumber)?.spent ?? 0;
    rows.push([day.dayNumber, date, day.perPerson.min, day.perPerson.max, spent]);
  }
  blank();

  rows.push([w.bookings], w.bookingsHead);
  for (const item of budget.payments.items) {
    const label = item.kind === "stop" ? (stopTitle.get(item.itemKey.slice(5)) ?? item.label) : item.label;
    rows.push([
      label,
      item.total,
      item.basis.currency,
      item.paid,
      item.remaining,
      item.dueDate,
      item.payAt ? t.trip.booking.payAt[item.payAt] : null,
      item.method ? t.trip.booking[item.method] : null,
      item.confirmation,
      item.notes,
    ]);
  }
  blank();

  rows.push([w.spending], w.spendingHead);
  for (const e of spending?.expenses ?? []) {
    if (e.kind === "settlement") continue;
    const forWhom = Object.keys(e.shares).filter((id) => e.shares[id] > 0).map(name).join(" + ");
    rows.push([
      e.dayNumber ?? w.before,
      e.label,
      t.trip.expense.categories[e.category],
      e.amount,
      e.currency,
      name(e.paidBy),
      forWhom,
      e.method ? t.trip.expense[e.method] : null,
      e.note,
    ]);
  }
  blank();

  if (spending && spending.balances.length > 1) {
    rows.push([fmt(w.settleUp, { currency })], w.settleHead);
    for (const b of spending.balances) rows.push([name(b.personId), b.paid, b.share, b.balance]);
    for (const x of spending.transfers) rows.push([fmt(w.pays, { from: name(x.from), to: name(x.to) }), x.amount]);
  }

  // A byte-order mark so Excel reads ¥, € and accents correctly.
  return "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
