"use client";

import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { formatMoneyExact } from "@/lib/money";
import { removeBooking, saveBooking } from "@/lib/trips/actions";
import {
  type Booking,
  type CostBasis,
  type CostUnit,
  CURRENCIES,
  type PaidStatus,
  type PayAt,
  type PayMethod,
  type Person,
} from "@/lib/trips/types";

/** Where the rest is paid, in form order. Labels: `t.trip.booking.payAt`. */
const PAY_AT: PayAt[] = ["online", "at_checkin", "on_arrival", "at_place"];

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
  const { t, locale } = useT();
  const b = t.trip.booking;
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
    if (!amount.trim() || !Number.isFinite(value) || value < 0) return setError(b.enterPrice);
    const paid = number(paidAmount);
    if (paidStatus === "part" && (!paidAmount.trim() || !Number.isFinite(paid) || paid < 0))
      return setError(b.enterPaid);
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
        {fmt(b.heading, { action: booking ? b.edit : b.mark, label })}
      </p>

      <div className="space-y-1.5">
        <span className="label">{b.price}</span>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label={b.priceLabel}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={b.amount}
            className="input w-32 tabular-nums"
            autoFocus
          />
          <select value={code} onChange={(e) => setCode(e.target.value)} aria-label={b.currency} className="input w-24">
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={per}
            onChange={(e) => setPer(e.target.value as CostBasis["per"])}
            aria-label={b.whoFor}
            className="input w-auto"
          >
            <option value="person">{b.perPerson}</option>
            <option value="group">{b.forEveryone}</option>
          </select>
          {kind === "cost" && (
            <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label={b.howOften} className="input w-auto">
              <option value="trip">{b.wholeTrip}</option>
              <option value="day">{b.eachDay}</option>
              <option value="night">{b.eachNight}</option>
            </select>
          )}
        </div>
        {whole !== null && (unit !== "trip" || per === "person") && (
          <p className="hint tabular-nums">{fmt(b.whole, { amount: formatMoneyExact(whole, code, locale) })}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="label">{b.paidSoFar}</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={b.paidSoFar}>
          {(
            [
              ["full", b.paidAll],
              ["part", b.paidPart],
              ["none", b.paidNone],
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
            aria-label={b.paidAmount}
            inputMode="decimal"
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
            placeholder={fmt(b.paidPlaceholder, { currency: code })}
            className="input w-44 tabular-nums"
          />
        )}
        {paidStatus !== "none" && adults.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-fg-muted">{b.paidBy}</span>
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
            <span className="label">{b.restDue}</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="input w-auto" />
          </label>
          <label className="space-y-1">
            <span className="label">{b.paidWhere}</span>
            <select value={payAt} onChange={(e) => setPayAt(e.target.value as PayAt | "")} className="input w-auto">
              <option value="">{b.notSure}</option>
              {PAY_AT.map((key) => (
                <option key={key} value={key}>
                  {b.payAt[key]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="label">{b.payBy}</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod | "")} className="input w-auto">
            <option value="">{b.notSure}</option>
            <option value="card">{b.card}</option>
            <option value="cash">{b.cash}</option>
          </select>
        </label>
        <label className="min-w-40 flex-1 space-y-1">
          <span className="label">{b.confirmation}</span>
          <input
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            maxLength={80}
            placeholder={b.optional}
            className="input w-full"
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="label">{b.notes}</span>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={500}
          placeholder={b.notesPlaceholder}
          className="input w-full"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {booking ? b.save : b.mark}
        </button>
        <button type="button" disabled={saving} onClick={onDone} className="btn btn-ghost btn-sm">
          {b.cancel}
        </button>
        {booking && (
          <button type="button" disabled={saving} onClick={remove} className="btn btn-ghost btn-sm ml-auto text-danger">
            {b.remove}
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
