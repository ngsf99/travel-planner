// The budget as a spreadsheet (CSV): estimate, per day, bookings, spending and settle-up.

import type { BudgetSummary, ItinerarySnapshot, SpendingSummary } from "@/lib/trips/types";

type Cell = string | number | null | undefined;

const cell = (value: Cell) => {
  if (value === null || value === undefined) return "";
  const text = typeof value === "number" ? String(Math.round(value * 100) / 100) : value;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const SOURCE = { estimate: "estimate", you: "your amount", booked: "booked" } as const;

export function budgetCsv(input: {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  budget: BudgetSummary;
  spending: SpendingSummary | null;
  snapshot: ItinerarySnapshot;
}): string {
  const { budget, spending } = input;
  const currency = budget.currency ?? "";
  const rows: Cell[][] = [];
  const blank = () => rows.push([]);
  const name = (id: string) => spending?.people.find((p) => p.id === id)?.name ?? id;
  const stopTitle = new Map(input.snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.title])));

  rows.push(["Trip", input.title], ["Destination", input.destination], ["Dates", `${input.startDate} to ${input.endDate}`]);
  rows.push(["Travelers", budget.travelers], ["Currency", currency]);
  if (budget.target) rows.push(["Your budget", budget.target.amount, budget.target.currency]);
  blank();

  rows.push(["Estimate (whole group)"], ["Item", "Details", "Low", "High", "Source"]);
  rows.push(["Stops in your plan", `${budget.priced} priced, ${budget.estimated} estimated, ${budget.free} free`, budget.stops.min, budget.stops.max, "plan"]);
  for (const line of budget.extras) {
    rows.push([
      line.label,
      line.note ?? "",
      line.total?.min ?? null,
      line.total?.max ?? null,
      line.off ? "not counted" : line.total ? SOURCE[line.source] : "not counted",
    ]);
  }
  if (budget.cardFee && budget.cardFee.percent > 0) {
    rows.push(["Card fees", `${budget.cardFee.percent}% on foreign spending`, budget.cardFee.total.min, budget.cardFee.total.max, "your card"]);
  }
  if (budget.buffer.percent > 0) {
    rows.push(["Buffer", `${budget.buffer.percent}%`, budget.buffer.total.min, budget.buffer.total.max, "you"]);
  }
  rows.push(["Total", "", budget.total.min, budget.total.max, ""], ["Per person", "", budget.perPerson.min, budget.perPerson.max, ""]);
  blank();

  rows.push(["Per day"], ["Day", "Date", "Per person low", "Per person high", "Spent (group)"]);
  for (const day of budget.byDay) {
    const date = input.snapshot.days.find((d) => d.dayNumber === day.dayNumber)?.date ?? "";
    const spent = spending?.byDay.find((d) => d.dayNumber === day.dayNumber)?.spent ?? 0;
    rows.push([day.dayNumber, date, day.perPerson.min, day.perPerson.max, spent]);
  }
  blank();

  rows.push(["Bookings"], ["Item", "Total", "Currency", "Paid", "Still to pay", "Due", "Paid at", "Card or cash", "Confirmation", "Notes"]);
  for (const item of budget.payments.items) {
    const label = item.kind === "stop" ? (stopTitle.get(item.itemKey.slice(5)) ?? item.label) : item.label;
    rows.push([label, item.total, item.basis.currency, item.paid, item.remaining, item.dueDate, item.payAt, item.method, item.confirmation, item.notes]);
  }
  blank();

  rows.push(["Spending"], ["Day", "What", "Type", "Amount", "Currency", "Paid by", "For", "Card or cash", "Note"]);
  for (const e of spending?.expenses ?? []) {
    if (e.kind === "settlement") continue;
    const forWhom = Object.keys(e.shares).filter((id) => e.shares[id] > 0).map(name).join(" + ");
    rows.push([e.dayNumber ?? "before", e.label, e.category, e.amount, e.currency, name(e.paidBy), forWhom, e.method, e.note]);
  }
  blank();

  if (spending && spending.balances.length > 1) {
    rows.push([`Settle up (${currency})`], ["Person", "Paid", "Share", "Balance"]);
    for (const b of spending.balances) rows.push([name(b.personId), b.paid, b.share, b.balance]);
    for (const t of spending.transfers) rows.push([`${name(t.from)} pays ${name(t.to)}`, t.amount]);
  }

  // A byte-order mark so Excel reads ¥, € and accents correctly.
  return "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
