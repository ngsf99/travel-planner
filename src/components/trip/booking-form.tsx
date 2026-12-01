"use client";

import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { formatMoneyExact } from "@/lib/money";
import { removeBooking, saveBooking } from "@/lib/trips/actions";
import {
  type Booking,
  type CostBasis,
  type CostUnit,
  CURRENCIES,
  type PaidStatus,
  type PayAt,
  type PaymentItem,
  type PayMethod,
  type Person,
} from "@/lib/trips/types";

export const PAY_AT_LABEL: Record<PayAt, string> = {
  online: "online",
  at_checkin: "at check-in",
  on_arrival: "on arrival",
  at_place: "at the place",
};

/** "9 Apr" from "2027-04-09". */
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "Paid ✓", "¥23,000 due 9 Apr at check-in", "Overdue: €40 due 2 Mar". */
export function paymentStatus(item: PaymentItem): string {
  if (item.status === "paid") return "Paid ✓";
  const when = [item.dueDate && shortDate(item.dueDate), item.payAt && PAY_AT_LABEL[item.payAt]].filter(Boolean).join(" ");
  const text = `${formatMoneyExact(item.remaining, item.basis.currency)} due${when ? ` ${when}` : ""}`;
  return item.status === "overdue" ? `Overdue: ${text}` : text;
}

type Props = {
  tripId: string;
  itemKey: string;
  label: string;
  /** The current booking, when editing one. */
  booking: Booking | null;
  /** What the price usually covers (from the estimate or the traveler's own amount). */
  fallback: Pick<CostBasis, "currency" | "per" | "unit"> | null;
  /** Stops are booked per visit, so they don't ask per night or day. */
  kind: "stop" | "cost";
  currency: string;
  travelers: number;
  nights: number;
  days: number;
  /** Who's on the trip, to say who paid. */
  people: Person[];
  onDone: () => void;
};

/** Mark something as booked: the real price, what's paid, when and how the rest is due. */
export function BookingForm({
  tripId,
  itemKey,
  label,
  booking,
  fallback,
  kind,
  currency,
  travelers,
  nights,
  days,
  people,
  onDone,
}: Props) {
  const adults = people.filter((p) => !p.child);
  const [paidBy, setPaidBy] = useState(booking?.paidBy ?? adults[0]?.id ?? "p0");
  const start = booking?.basis ?? fallback;
  const [amount, setAmount] = useState(booking ? String(booking.basis.amount.max) : "");
  const [code, setCode] = useState(start?.currency ?? currency);
  const [per, setPer] = useState<CostBasis["per"]>(start?.per ?? (kind === "stop" ? "person" : "group"));
  const [unit, setUnit] = useState<CostUnit>(kind === "stop" ? "trip" : (start?.unit ?? "trip"));
  const [paidStatus, setPaidStatus] = useState<PaidStatus>(booking?.paidStatus ?? "full");
  const [paidAmount, setPaidAmount] = useState(booking?.paidStatus === "part" ? String(booking.paidAmount) : "");
  const [dueDate, setDueDate] = useState(booking?.dueDate ?? "");
  const [payAt, setPayAt] = useState<PayAt | "">(booking?.payAt ?? "");
  const [method, setMethod] = useState<PayMethod | "">(booking?.method ?? "");
  const [confirmation, setConfirmation] = useState(booking?.confirmation ?? "");
  const [notes, setNotes] = useState(booking?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const value = Number(amount.replace(/[,\s]/g, ""));
  const whole =
    Number.isFinite(value) && amount.trim()
      ? value * (per === "person" ? travelers : 1) * (unit === "night" ? nights : unit === "day" ? days : 1)
      : null;
  const number = (text: string) => Number(text.replace(/[,\s]/g, ""));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!amount.trim() || !Number.isFinite(value) || value < 0) return setError("Enter the price you're paying.");
    const paid = number(paidAmount);
    if (paidStatus === "part" && (!paidAmount.trim() || !Number.isFinite(paid) || paid < 0))
      return setError("Enter how much you've paid so far.");
    setError(null);
    startSaving(async () => {
      const result = await saveBooking(tripId, {
        itemKey,
        label,
        amount: value,
        currency: code,
        per,
        unit,
        paidStatus,
        paidAmount: paidStatus === "part" ? paid : 0,
        dueDate: paidStatus === "full" || !dueDate ? null : dueDate,
        payAt: paidStatus === "full" || !payAt ? null : payAt,
        method: method || null,
        paidBy: paidStatus === "none" ? null : paidBy,
        confirmation,
        notes,
      });
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  function remove() {
    setError(null);
    startSaving(async () => {
      const result = await removeBooking(tripId, itemKey);
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  return (
    <form className="space-y-3" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
      <p className="font-medium">
        {booking ? "Edit booking" : "Mark as booked"}: {label}
      </p>

      <div className="space-y-1.5">
        <span className="label">Price you&apos;re paying</span>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Price"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="input w-32 tabular-nums"
            autoFocus
          />
          <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Currency" className="input w-24">
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={per}
            onChange={(e) => setPer(e.target.value as CostBasis["per"])}
            aria-label="Who it's for"
            className="input w-auto"
          >
            <option value="person">per person</option>
            <option value="group">for everyone</option>
          </select>
          {kind === "cost" && (
            <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label="How often" className="input w-auto">
              <option value="trip">whole trip</option>
              <option value="day">each day</option>
              <option value="night">each night</option>
            </select>
          )}
        </div>
        {whole !== null && (unit !== "trip" || per === "person") && (
          <p className="hint tabular-nums">Whole booking: {formatMoneyExact(whole, code)}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="label">Paid so far</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Paid so far">
          {(
            [
              ["full", "All of it"],
              ["part", "A deposit or part"],
              ["none", "Nothing yet"],
            ] as const
          ).map(([status, text]) => (
            <button
              key={status}
              type="button"
              className="chip h-8 px-3 text-xs"
              aria-pressed={paidStatus === status}
              onClick={() => setPaidStatus(status)}
            >
              {text}
            </button>
          ))}
        </div>
        {paidStatus === "part" && (
          <input
            aria-label="Amount paid so far"
            inputMode="decimal"
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
            placeholder={`Paid so far, in ${code}`}
            className="input w-44 tabular-nums"
          />
        )}
        {paidStatus !== "none" && adults.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-fg-muted">Paid by</span>
            <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="input w-auto">
              {adults.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {paidStatus !== "full" && (
        <div className="flex flex-wrap gap-2">
          <label className="space-y-1">
            <span className="label">Rest due</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="input w-auto" />
          </label>
          <label className="space-y-1">
            <span className="label">Paid</span>
            <select value={payAt} onChange={(e) => setPayAt(e.target.value as PayAt | "")} className="input w-auto">
              <option value="">Not sure</option>
              {(Object.keys(PAY_AT_LABEL) as PayAt[]).map((key) => (
                <option key={key} value={key}>
                  {PAY_AT_LABEL[key]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="label">Pay by</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod | "")} className="input w-auto">
            <option value="">Not sure</option>
            <option value="card">Card</option>
            <option value="cash">Cash</option>
          </select>
        </label>
        <label className="min-w-40 flex-1 space-y-1">
          <span className="label">Confirmation number</span>
          <input
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            maxLength={80}
            placeholder="Optional"
            className="input w-full"
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="label">Notes</span>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={500}
          placeholder="Optional, e.g. late check-in requested"
          className="input w-full"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {booking ? "Save booking" : "Mark as booked"}
        </button>
        <button type="button" disabled={saving} onClick={onDone} className="btn btn-ghost btn-sm">
          Cancel
        </button>
        {booking && (
          <button type="button" disabled={saving} onClick={remove} className="btn btn-ghost btn-sm ml-auto text-danger">
            Remove booking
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
