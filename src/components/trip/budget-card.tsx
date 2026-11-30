"use client";

import { ChevronDown, LoaderCircle, Wallet } from "lucide-react";
import { useState, useTransition } from "react";

import { formatMoney, formatMoneyRange } from "@/lib/money";
import { setTripBudget } from "@/lib/trips/actions";
import { type BudgetSummary, CURRENCIES, type Money } from "@/lib/trips/types";

import { CATEGORY } from "./category";

type Props = {
  tripId: string;
  budget: BudgetSummary;
  /** "loading" while the plan's costs are being read, an error message, or null. */
  status: string | null;
  homeCurrency: string;
};

type Standing = { label: string; tone: string; bar: string };

/** Where the plan's estimated total sits against the traveler's budget. */
function standing(total: Money, target: number | null): Standing | null {
  if (target === null) return null;
  if (total.max <= target) return { label: "Within budget", tone: "badge-success", bar: "bg-success" };
  if (total.min <= target) return { label: "May go over", tone: "badge-warning", bar: "bg-warning" };
  return { label: "Over budget", tone: "badge-danger", bar: "bg-danger" };
}

/**
 * Estimated spend for the stops in the plan: per person, for the group, in the traveler's home
 * currency, per day and by category, against an optional budget for the trip.
 */
export function BudgetCard({ tripId, budget, status, homeCurrency }: Props) {
  const { currency } = budget;

  if (!currency) {
    return (
      <section className="card flex items-center gap-3.5 px-4 py-3.5 sm:px-5" aria-live="polite">
        <Tile>
          {status === "loading" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Wallet className="size-5" aria-hidden />}
        </Tile>
        <p className="min-w-0 flex-1 text-fg-muted">
          {status === "loading"
            ? "Adding up the costs in your plan…"
            : (status ?? "No prices in this plan yet. Ask the trip assistant to add cost estimates.")}
        </p>
      </section>
    );
  }

  const target = budget.target?.inTripCurrency ?? null;
  const verdict = standing(budget.total, target);
  const home = budget.home;
  const inHome = (money: Money) =>
    home ? formatMoneyRange({ min: money.min * home.rate, max: money.max * home.rate }, home.currency) : null;

  return (
    <section className="card overflow-hidden" aria-label="Estimated budget">
      <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
        <Tile>
          <Wallet className="size-5" aria-hidden />
        </Tile>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-bold tabular-nums">≈ {formatMoneyRange(budget.perPerson, currency)}</span>
            <span className="text-sm text-fg-muted">per person</span>
          </p>
          <p className="mt-0.5 text-xs text-fg-subtle tabular-nums">
            {budget.travelers > 1 && `${formatMoneyRange(budget.total, currency)} for ${budget.travelers} · `}
            {home && `≈ ${inHome(budget.perPerson)} per person · `}
            stops in your plan
          </p>
        </div>
        {verdict && <span className={`badge shrink-0 ${verdict.tone}`}>{verdict.label}</span>}
      </div>

      <details className="group border-t">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-muted/60 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="font-semibold">Budget details</span>
            <span className="text-fg-muted">
              {" · "}
              {budget.target
                ? `Your budget ${formatMoney(budget.target.amount, budget.target.currency)}`
                : "Set a budget for the trip"}
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" aria-hidden />
        </summary>

        <div className="space-y-5 px-4 pb-4 sm:px-5">
          {target !== null && verdict && <BudgetBar total={budget.total} target={target} currency={currency} verdict={verdict} />}
          {budget.target && target === null && (
            <p className="text-xs text-fg-muted">
              Your budget is in {budget.target.currency}, which can&apos;t be converted to {currency} right now, so it
              isn&apos;t compared.
            </p>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="stat-label">Per person, by day</h3>
              <ul className="mt-2 space-y-1.5">
                {budget.byDay.map((day) => (
                  <li key={day.dayNumber} className="flex justify-between gap-3 tabular-nums">
                    <span className="text-fg-muted">Day {day.dayNumber}</span>
                    <span>{day.perPerson.max > 0 ? formatMoneyRange(day.perPerson, currency) : "Free"}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="stat-label">Group total, by type</h3>
              <ul className="mt-2 space-y-1.5">
                {budget.byCategory.map(({ category, total }) => {
                  const meta = CATEGORY[category];
                  const Icon = meta.icon;
                  return (
                    <li key={category} className="flex items-center justify-between gap-3 tabular-nums">
                      <span className="flex items-center gap-1.5 text-fg-muted">
                        <Icon className="size-3.5" aria-hidden /> {meta.label}
                      </span>
                      <span>{formatMoneyRange(total, currency)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <BudgetForm
            key={`${budget.target?.amount ?? ""}-${budget.target?.currency ?? ""}`}
            tripId={tripId}
            target={budget.target}
            travelers={budget.travelers}
            defaultCurrency={budget.target?.currency ?? homeCurrency}
          />

          <p className="hint">
            Adds up the cost of each stop in your plan ({budget.priced} priced, {budget.free} free
            {budget.unpriced > 0 && `, ${budget.unpriced} without a usable price`}). Hotels, flights and getting between
            stops aren&apos;t included.
            {budget.ratesDate && ` Exchange rates from the European Central Bank, ${budget.ratesDate}.`}
          </p>
          {status && status !== "loading" && <p className="text-xs text-warning">{status}</p>}
        </div>
      </details>
    </section>
  );
}

function Tile({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
      {children}
    </span>
  );
}

/** The estimate's low–high range on a track, with a line where the budget is. */
function BudgetBar({
  total,
  target,
  currency,
  verdict,
}: {
  total: Money;
  target: number;
  currency: string;
  verdict: Standing;
}) {
  const scale = Math.max(target, total.max) * 1.08 || 1;
  const pct = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
  const left = target - total.max;
  return (
    <div>
      <div className="relative h-2.5 rounded-full bg-surface-muted">
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent/50" style={{ width: pct(total.min) }} />
        <div
          className={`absolute inset-y-0 rounded-full ${verdict.bar}`}
          style={{ left: pct(total.min), width: `calc(${pct(total.max)} - ${pct(total.min)})` }}
        />
        <div className="absolute -inset-y-1 w-0.5 rounded-full bg-fg" style={{ left: pct(target) }} aria-hidden />
      </div>
      <p className="mt-2 text-xs text-fg-muted tabular-nums">
        Plan ≈ {formatMoneyRange(total, currency)} against your {formatMoney(target, currency)}
        {left >= 0 ? ` · about ${formatMoney(left, currency)} to spare at the high end` : ""}
      </p>
    </div>
  );
}

function BudgetForm({
  tripId,
  target,
  travelers,
  defaultCurrency,
}: {
  tripId: string;
  target: BudgetSummary["target"];
  travelers: number;
  defaultCurrency: string;
}) {
  const [amount, setAmount] = useState(target ? String(target.amount) : "");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function save(next: number | null) {
    setError(null);
    startSaving(async () => {
      const result = await setTripBudget(tripId, { amount: next, currency });
      if (result.error) setError(result.error);
      if (next === null) setAmount("");
    });
  }

  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const value = Number(amount.replace(/[,\s]/g, ""));
        if (!Number.isFinite(value) || value <= 0) {
          setError("Enter an amount above zero.");
          return;
        }
        save(value);
      }}
    >
      <label htmlFor="trip-budget" className="label">
        Budget for the whole trip{travelers > 1 ? ` (all ${travelers} travelers)` : ""}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="trip-budget"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 3000"
          className="input w-36 tabular-nums"
        />
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          aria-label="Currency"
          className="input w-24"
        >
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {target ? "Update" : "Set budget"}
        </button>
        {target && (
          <button type="button" disabled={saving} onClick={() => save(null)} className="btn btn-ghost">
            Remove
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
