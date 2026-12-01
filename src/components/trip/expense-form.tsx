"use client";

import { LoaderCircle, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { formatMoneyExact } from "@/lib/money";
import { deleteExpense, saveExpense } from "@/lib/trips/actions";
import { CURRENCIES, type Expense, type ExpenseCategory, type Person, type PayMethod } from "@/lib/trips/types";

export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  food: "Food & drink",
  transport: "Transport",
  tickets: "Tickets",
  shopping: "Shopping",
  stay: "Stay",
  other: "Other",
};

/** A new entry's starting values, e.g. from "Log spending" on a stop. */
export type ExpenseDraft = Partial<Pick<Expense, "dayNumber" | "activityId" | "label" | "category">>;

type Props = {
  tripId: string;
  people: Person[];
  days: { dayNumber: number; date: string }[];
  stops: { id: string; title: string; dayNumber: number }[];
  currency: string;
  /** The entry being edited, or null for a new one. */
  expense: Expense | null;
  draft: ExpenseDraft;
  onDone: () => void;
};

/** Today's day of the trip, if the trip is on. */
function todaysDay(days: Props["days"]): number | null {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return days.find((d) => d.date === iso)?.dayNumber ?? null;
}

/** Log money spent on the trip: how much, what for, which day, who paid and who it's for. */
export function ExpenseForm({ tripId, people, days, stops, currency, expense, draft, onDone }: Props) {
  const adults = people.filter((p) => !p.child);
  const [label, setLabel] = useState(expense?.label ?? draft.label ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [code, setCode] = useState(expense?.currency ?? currency);
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? draft.category ?? "food");
  // A new entry made during the trip defaults to today (the form only renders in the browser).
  const [day, setDay] = useState<string>(() =>
    String(expense ? (expense.dayNumber ?? "") : (draft.dayNumber ?? todaysDay(days) ?? days[0]?.dayNumber ?? "")),
  );
  const [activityId, setActivityId] = useState(expense?.activityId ?? draft.activityId ?? "");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? adults[0]?.id ?? "p0");
  const initialShares = expense?.shares ?? Object.fromEntries(adults.map((p) => [p.id, 1]));
  const [splitWith, setSplitWith] = useState<string[]>(Object.keys(initialShares).filter((id) => initialShares[id] > 0));
  const weights = Object.values(initialShares);
  const [custom, setCustom] = useState(weights.some((w) => w !== weights[0]));
  const [amounts, setAmounts] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initialShares).map(([id, w]) => [id, String(w)])),
  );
  const [method, setMethod] = useState<PayMethod | "">(expense?.method ?? "card");
  const [note, setNote] = useState(expense?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const value = Number(amount.replace(/[,\s]/g, ""));
  const dayStops = stops.filter((s) => String(s.dayNumber) === day);
  const customTotal = splitWith.reduce((sum, id) => sum + (Number(amounts[id]) || 0), 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return setError("Say what it was for.");
    if (!Number.isFinite(value) || value <= 0) return setError("Enter how much it cost.");
    if (splitWith.length === 0) return setError("Pick at least one person it's for.");
    const shares = Object.fromEntries(splitWith.map((id) => [id, custom ? Number(amounts[id]) || 0 : 1]));
    if (custom && Math.abs(customTotal - value) > Math.max(0.01, value * 0.005))
      return setError(`The amounts add up to ${formatMoneyExact(customTotal, code)}, not ${formatMoneyExact(value, code)}.`);
    setError(null);
    startSaving(async () => {
      const result = await saveExpense(tripId, {
        id: expense?.id ?? null,
        kind: "expense",
        dayNumber: day ? Number(day) : null,
        label: label.trim(),
        category,
        amount: value,
        currency: code,
        activityId: activityId || null,
        paidBy,
        shares,
        method: method || null,
        note,
      });
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  function remove() {
    if (!expense) return;
    startSaving(async () => {
      const result = await deleteExpense(tripId, expense.id);
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg">{expense ? "Edit spending" : "Add spending"}</h2>
        <button type="button" onClick={onDone} aria-label="Close" className="btn btn-ghost btn-icon btn-sm">
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          className="input w-36 text-md tabular-nums"
          autoFocus
        />
        <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Currency" className="input w-24">
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          aria-label="What for"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What for? e.g. Lunch at Nishiki"
          maxLength={120}
          className="input min-w-48 flex-1"
        />
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category">
        {(Object.keys(EXPENSE_LABEL) as ExpenseCategory[]).map((key) => (
          <button
            key={key}
            type="button"
            className="chip h-8 px-3 text-xs"
            aria-pressed={category === key}
            onClick={() => setCategory(key)}
          >
            {EXPENSE_LABEL[key]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="label">Day</span>
          <select
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setActivityId("");
            }}
            className="input w-auto"
          >
            <option value="">Before the trip</option>
            {days.map((d) => (
              <option key={d.dayNumber} value={d.dayNumber}>
                Day {d.dayNumber}
              </option>
            ))}
          </select>
        </label>
        {dayStops.length > 0 && (
          <label className="min-w-40 flex-1 space-y-1">
            <span className="label">At a stop (optional)</span>
            <select value={activityId} onChange={(e) => setActivityId(e.target.value)} className="input w-full">
              <option value="">None</option>
              {dayStops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="label">Paid by</span>
          <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="input w-auto">
            {adults.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">Card or cash</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod | "")} className="input w-auto">
            <option value="card">Card</option>
            <option value="cash">Cash</option>
            <option value="">Not sure</option>
          </select>
        </label>
      </div>

      {adults.length > 1 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="label">For</span>
            <button type="button" className="link text-xs" onClick={() => setCustom(!custom)}>
              {custom ? "Split evenly" : "Custom amounts"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {adults.map((p) => {
              const on = splitWith.includes(p.id);
              return (
                <span key={p.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="chip h-8 px-3 text-xs"
                    aria-pressed={on}
                    onClick={() => setSplitWith(on ? splitWith.filter((id) => id !== p.id) : [...splitWith, p.id])}
                  >
                    {p.name}
                  </button>
                  {custom && on && (
                    <input
                      aria-label={`${p.name}'s part`}
                      inputMode="decimal"
                      value={amounts[p.id] ?? ""}
                      onChange={(e) => setAmounts({ ...amounts, [p.id]: e.target.value })}
                      className="input h-8 w-24 text-xs tabular-nums"
                    />
                  )}
                </span>
              );
            })}
          </div>
          {!custom && splitWith.length > 0 && Number.isFinite(value) && value > 0 && (
            <p className="hint tabular-nums">{formatMoneyExact(value / splitWith.length, code)} each</p>
          )}
        </div>
      )}

      <input
        aria-label="Note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        placeholder="Note (optional)"
        className="input w-full"
      />

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {expense ? "Save" : "Add"}
        </button>
        <button type="button" disabled={saving} onClick={onDone} className="btn btn-ghost">
          Cancel
        </button>
        {expense && (
          <button type="button" disabled={saving} onClick={remove} className="btn btn-ghost ml-auto text-danger">
            Delete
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

/** The expense form in a bottom sheet on phones and a centered dialog on larger screens. */
export function ExpenseSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-fg/40" onClick={onClose} />
      <div className="card relative max-h-[90dvh] w-full overflow-y-auto rounded-b-none px-4 py-4 sm:max-w-lg sm:rounded-b-xl sm:px-5">
        {children}
      </div>
    </div>
  );
}
