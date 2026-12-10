"use client";

import {
  BadgePercent,
  BedDouble,
  CarTaxiFront,
  ChevronDown,
  CreditCard,
  Download,
  HandCoins,
  Landmark,
  LifeBuoy,
  LoaderCircle,
  type LucideIcon,
  Plane,
  Plus,
  Printer,
  Receipt,
  ShieldCheck,
  Smartphone,
  Stamp,
  Ticket,
  TramFront,
  TriangleAlert,
  Banknote,
  Lightbulb,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import { Link } from "@/i18n/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { formatMoney, formatMoneyExact, formatMoneyRange } from "@/lib/money";
import { saveExpense, setTravelers, setTripBudget, updateTripCosts } from "@/lib/trips/actions";
import {
  type BudgetSummary,
  type CostBasis,
  type CostUnit,
  CURRENCIES,
  type ExtraKind,
  type ExtraLine,
  type LimitCheck,
  type LimitKey,
  type Money,
  type Expense,
  type PaymentItem,
  type Person,
  type SpendingSummary,
} from "@/lib/trips/types";

import { BookingForm, paymentStatus } from "./booking-form";
import { EXPENSE_LABEL, type ExpenseDraft } from "./expense-form";
import { CATEGORY } from "./category";

type Props = {
  tripId: string;
  budget: BudgetSummary;
  /** "loading" while the stops' cost notes are being read, an error message, or null. */
  status: string | null;
  /** The same for the trip-cost estimates (getting there, stay, meals...). */
  extrasStatus: string | null;
  /** The same for the guessed stop prices. */
  stopsStatus: string | null;
  homeCurrency: string;
  /** Profile fields the budget would use but that aren't filled in. */
  profileGaps: ProfileGaps;
  /** Stop titles by activity id, for the Cash and Payments views. */
  stopNames: Record<string, string>;
  spending: SpendingSummary | null;
  people: Person[];
  onAddSpending: (draft?: ExpenseDraft) => void;
  onEditExpense: (expense: Expense) => void;
  /** Sends a "make it cheaper" request to the trip assistant. */
  onMakeCheaper: (text: string) => void;
  /** How much the last "make it cheaper" changed the total (positive = saved), once settled. */
  savings: number | null;
  onDismissSavings: () => void;
};

type Tab = "estimate" | "payments" | "spending" | "cash";

type ProfileGaps = { homeAirport: boolean; passport: boolean; cardFee: boolean };

type Standing = { label: string; tone: string; bar: string };

const KIND_ICON: Record<ExtraKind, LucideIcon> = {
  getting_there: Plane,
  stay: BedDouble,
  transfers: CarTaxiFront,
  getting_around: TramFront,
  meals: UtensilsCrossed,
  tourist_tax: Landmark,
  tips: HandCoins,
  entry: Stamp,
  insurance: ShieldCheck,
  data: Smartphone,
  custom: Receipt,
};

/** What a typed amount usually covers, per kind of cost. */
const DEFAULT_BASIS: Record<ExtraKind, Pick<CostBasis, "per" | "unit">> = {
  getting_there: { per: "person", unit: "trip" },
  stay: { per: "group", unit: "night" },
  transfers: { per: "group", unit: "trip" },
  getting_around: { per: "group", unit: "trip" },
  meals: { per: "person", unit: "day" },
  tourist_tax: { per: "group", unit: "trip" },
  tips: { per: "group", unit: "trip" },
  entry: { per: "person", unit: "trip" },
  insurance: { per: "person", unit: "trip" },
  data: { per: "person", unit: "trip" },
  custom: { per: "group", unit: "trip" },
};

const BUFFERS = [0, 5, 10, 15, 20];

/** Spent day to day rather than booked. */
const DAY_TO_DAY_KINDS = new Set<ExtraKind>(["getting_around", "meals", "tips"]);

/** Where the plan's estimated total sits against the traveler's budget. */
function standing(total: Money, target: number | null): Standing | null {
  if (target === null) return null;
  if (total.max <= target) return { label: "Within budget", tone: "badge-success", bar: "bg-success" };
  if (total.min <= target) return { label: "May go over", tone: "badge-warning", bar: "bg-warning" };
  return { label: "Over budget", tone: "badge-danger", bar: "bg-danger" };
}

/** "≈ ¥2,500–4,000 per person a day", "¥30,000 a night for everyone", "€90 for everyone". */
function describeBasis(basis: CostBasis, approx: boolean, travelers: number): string {
  const value = approx ? `≈ ${formatMoneyRange(basis.amount, basis.currency)}` : formatMoneyExact(basis.amount.max, basis.currency);
  const when = basis.unit === "day" ? " a day" : basis.unit === "night" ? " a night" : "";
  if (basis.per === "person") return `${value} per person${when}`;
  return `${value}${when}${travelers > 1 ? " for everyone" : ""}`;
}

type TileProps = Pick<Props, "budget" | "status" | "extrasStatus" | "stopsStatus" | "spending" | "savings" | "onDismissSavings"> & {
  open: boolean;
  /** Id of the details panel this tile opens. */
  controls: string;
  onToggle: () => void;
  /** Opens the details with the "make it cheaper" form ready. */
  onMakeCheaper: () => void;
};

/** How many parts of the total the tile lists. */
const TILE_LINES = 4;

/**
 * The estimated cost of the whole trip at a glance: per person and for the group, where it sits
 * against the budget, the biggest parts of it, and what's paid and what to bring in cash. The full
 * breakdown is in `BudgetDetails`.
 */
export function BudgetTile({
  budget,
  status,
  extrasStatus,
  stopsStatus,
  spending,
  savings,
  onDismissSavings,
  open,
  controls,
  onToggle,
  onMakeCheaper,
}: TileProps) {
  const { currency } = budget;
  const statuses = [status, extrasStatus, stopsStatus];
  const loading = statuses.includes("loading");
  const error = statuses.find((s) => s && s !== "loading");

  if (!currency) {
    return (
      <section id="trip-costs" className="card flex flex-col gap-2 p-4" aria-live="polite">
        <p className="stat-label flex items-center gap-2">
          {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Wallet className="size-4" aria-hidden />}
          Estimated cost
        </p>
        <p className="text-fg-muted">
          {loading
            ? "Adding up what your trip will cost…"
            : (error ?? "No prices in this plan yet. Ask the trip assistant to add cost estimates.")}
        </p>
      </section>
    );
  }

  const target = budget.target?.inTripCurrency ?? null;
  const verdict = standing(budget.total, target);
  const home = budget.home;
  const wholeTrip = budget.extras.length > 0;
  const overLimits = (spending?.limits ?? []).filter((c) => c.estimate.level !== "ok" || c.spent.level === "over");

  // The parts of the total, biggest first.
  const lines: { key: string; icon: LucideIcon; label: string; total: Money }[] = [
    { key: "stops", icon: Ticket, label: "Stops in your plan", total: budget.stops },
    ...budget.extras.flatMap((line) =>
      line.total && !line.off ? [{ key: line.id, icon: KIND_ICON[line.kind], label: line.label, total: line.total }] : [],
    ),
    ...(budget.cardFee && budget.cardFee.total.max > 0
      ? [{ key: "card-fee", icon: CreditCard, label: "Card fees abroad", total: budget.cardFee.total }]
      : []),
    ...(budget.buffer.percent > 0
      ? [{ key: "buffer", icon: LifeBuoy, label: `Buffer, ${budget.buffer.percent}%`, total: budget.buffer.total }]
      : []),
  ]
    .filter((line) => line.total.max > 0)
    .sort((x, y) => y.total.max - x.total.max);

  const payments = budget.payments.items.filter((i) => !i.removed);
  const overdue = payments.filter((i) => i.status === "overdue").length;

  return (
    <section id="trip-costs" className="card flex flex-col p-4" aria-label="Estimated budget">
      <div className="flex items-center gap-2">
        <p className="stat-label flex min-w-0 flex-1 items-center gap-2">
          {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Estimated cost
        </p>
        {verdict && <span className={`badge shrink-0 ${verdict.tone}`}>{verdict.label}</span>}
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-bold tabular-nums">≈ {formatMoneyRange(budget.perPerson, currency)}</span>
        <span className="text-sm text-fg-muted">per person</span>
      </p>
      <p className="mt-0.5 text-xs text-fg-subtle tabular-nums" aria-live="polite">
        {budget.travelers > 1 && `${formatMoneyRange(budget.total, currency)} for ${budget.travelers} · `}
        {home &&
          `≈ ${formatMoneyRange({ min: budget.perPerson.min * home.rate, max: budget.perPerson.max * home.rate }, home.currency)} per person · `}
        {extrasStatus === "loading"
          ? "estimating getting there, stay, meals and fees…"
          : stopsStatus === "loading"
            ? "estimating missing prices…"
            : wholeTrip
              ? "whole trip"
              : "stops in your plan"}
      </p>

      <div className="mt-3">
        {target !== null && verdict ? (
          <BudgetBar total={budget.total} target={target} currency={currency} verdict={verdict} compact />
        ) : (
          <p className="text-xs text-fg-muted">
            {budget.target
              ? `Your budget is in ${budget.target.currency}, which can't be converted to ${currency} right now.`
              : "No budget set yet. Add one in the details to see how the plan compares."}
          </p>
        )}
      </div>

      {overLimits.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {overLimits.map((check) => limitSentence(check, currency)).join(" · ")}
        </p>
      )}
      {savings !== null && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-xs">
          <span className="min-w-0 flex-1">
            {Math.abs(savings) < 1
              ? "Make it cheaper: no change to the estimate yet."
              : savings > 0
                ? `Make it cheaper saved ≈ ${formatMoney(savings, currency)} on the estimate.`
                : `The last change added ≈ ${formatMoney(-savings, currency)} to the estimate.`}
          </span>
          <button type="button" className="link-muted" onClick={onDismissSavings}>
            Dismiss
          </button>
        </p>
      )}

      {/* On phones the list waits in the details, so the day plan isn't pushed a screen down. */}
      <div className="hidden sm:block">
        <h3 className="mt-4 text-xs font-semibold text-fg-subtle">Biggest costs{budget.travelers > 1 ? `, for ${budget.travelers}` : ""}</h3>
        <ul className="mt-1.5 space-y-1.5">
          {lines.slice(0, TILE_LINES).map(({ key, icon: Icon, label, total }) => (
            <li key={key} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon className="size-3.5 shrink-0 self-center text-fg-subtle" aria-hidden />
                <span className="truncate">{label}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatMoneyRange(total, currency)}</span>
            </li>
          ))}
          {extrasStatus === "loading" && budget.extras.length === 0 && (
            <li className="flex items-center gap-2 text-xs text-fg-muted">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              Estimating getting there, your stay, getting around and meals…
            </li>
          )}
          {lines.length > TILE_LINES && <li className="text-xs text-fg-subtle">and {lines.length - TILE_LINES} more in the details</li>}
        </ul>

        {(budget.payments.booked > 0 || budget.cash.total.max > 0) && (
          <ul className="mt-3 space-y-1 text-xs text-fg-muted tabular-nums">
            {budget.payments.booked > 0 && (
              <li className="flex items-center gap-1.5">
                <CreditCard className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                <span>
                  {formatMoney(budget.payments.paid, currency)} paid of {formatMoney(budget.payments.booked, currency)} booked
                  {overdue > 0 && <span className="font-semibold text-danger"> · {overdue} overdue</span>}
                </span>
              </li>
            )}
            {budget.cash.total.max > 0 && (
              <li className="flex items-center gap-1.5">
                <Banknote className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                Bring ≈ {formatMoneyRange(budget.cash.total, currency)} in cash
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
          Budget details
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={onMakeCheaper}>
          <BadgePercent className="size-4" aria-hidden /> Make it cheaper
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-warning">{error}</p>}
    </section>
  );
}

type DetailsProps = Omit<Props, "savings" | "onDismissSavings"> & {
  /** Whether the "make it cheaper" form is showing. */
  cheaperOpen: boolean;
  onCheaperOpenChange: (open: boolean) => void;
};

/**
 * Everything behind the estimate: the stops in the plan plus getting there, the stay, transfers,
 * getting around, meals, the traveler's own items and a buffer, with payments, spending and cash.
 */
export function BudgetDetails({
  tripId,
  budget,
  status,
  extrasStatus,
  stopsStatus,
  homeCurrency,
  profileGaps,
  stopNames,
  spending,
  people,
  onAddSpending,
  onEditExpense,
  onMakeCheaper,
  cheaperOpen,
  onCheaperOpenChange,
}: DetailsProps) {
  const [tab, setTab] = useState<Tab>("estimate");
  const { currency } = budget;
  const statuses = [status, extrasStatus, stopsStatus];
  if (!currency) return null;

  const target = budget.target?.inTripCurrency ?? null;
  const verdict = standing(budget.total, target);
  // The form's "ask" closes it; opening it from the tile shows the Estimate tab it lives on.
  const shown = cheaperOpen ? "estimate" : tab;

  return (
    <div className="space-y-5">
      {target !== null && verdict && <BudgetBar total={budget.total} target={target} currency={currency} verdict={verdict} />}
      {budget.target && target === null && (
        <p className="text-xs text-fg-muted">
          Your budget is in {budget.target.currency}, which can&apos;t be converted to {currency} right now, so it
          isn&apos;t compared.
        </p>
      )}

      <div role="tablist" aria-label="Budget views" className="segmented">
        {(
          [
            ["estimate", "Estimate"],
            ["payments", "Payments"],
            ["spending", "Spending"],
            ["cash", "Cash"],
          ] as const
        ).map(([value, text]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={shown === value}
            onClick={() => {
              setTab(value);
              if (value !== "estimate") onCheaperOpenChange(false);
            }}
            className="segmented-item"
          >
            <span>
              {text}
              {value === "payments" && budget.payments.items.some((i) => i.status === "overdue") && (
                <span className="ml-1 inline-block size-1.5 rounded-full bg-danger align-middle" aria-label="overdue payments" />
              )}
            </span>
          </button>
        ))}
      </div>

      {shown === "payments" && <Payments budget={budget} currency={currency} stopNames={stopNames} />}
      {shown === "cash" && <CashView budget={budget} currency={currency} stopNames={stopNames} />}
      {shown === "spending" && spending && (
        <SpendingView
          tripId={tripId}
          budget={budget}
          spending={spending}
          stopNames={stopNames}
          onAdd={() => onAddSpending()}
          onEdit={onEditExpense}
        />
      )}

      {shown === "estimate" && (
        <>
          <Travelers
            key={`${budget.travelers}-${budget.childAges.join(",")}`}
            tripId={tripId}
            travelers={budget.travelers}
            childAges={budget.childAges}
            names={people.filter((p) => !p.child).map((p) => p.name)}
          />

          <MakeCheaper
            days={budget.byDay.length}
            currency={currency}
            open={cheaperOpen}
            onOpenChange={onCheaperOpenChange}
            onSend={onMakeCheaper}
          />

          <Limits tripId={tripId} checks={spending?.limits ?? []} currency={currency} homeCurrency={homeCurrency} />

          <Breakdown
            tripId={tripId}
            budget={budget}
            currency={currency}
            extrasLoading={extrasStatus === "loading"}
            profileGaps={profileGaps}
            people={people}
          />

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
              <p className="mt-1.5 text-xs text-fg-subtle">Stops, meals and getting around.</p>
            </div>
            {budget.byCategory.length > 0 && (
              <div>
                <h3 className="stat-label">Stops by type</h3>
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
                <p className="mt-1.5 text-xs text-fg-subtle">
                  {budget.travelers === 1 ? "For you." : budget.travelers === 2 ? "For both of you." : `For all ${budget.travelers}.`}
                </p>
              </div>
            )}
          </div>
        </>
      )}

      <BudgetForm
        key={`${budget.target?.amount ?? ""}-${budget.target?.currency ?? ""}`}
        tripId={tripId}
        target={budget.target}
        travelers={budget.travelers}
        defaultCurrency={budget.target?.currency ?? homeCurrency}
      />

      <div className="flex flex-wrap gap-2">
        <a href={`/api/trips/${tripId}/budget.csv`} className="btn btn-secondary btn-sm">
          <Download className="size-4" aria-hidden /> Download spreadsheet
        </a>
        <Link href={`/trips/${tripId}/budget`} className="btn btn-ghost btn-sm">
          <Printer className="size-4" aria-hidden /> Print summary
        </Link>
      </div>

      <p className="hint">
        Trip costs and guessed prices are typical prices estimated by Claude, not quotes: replace them with what you
        actually pay. Getting there starts from the home airport in your profile, and visa fees use your passport
        country.
        {budget.ratesDate && ` Exchange rates from the European Central Bank, ${budget.ratesDate}.`}
      </p>
      {statuses.map(
        (message, i) =>
          message &&
          message !== "loading" && (
            <p key={i} className="text-xs text-warning">
              {message}
            </p>
          ),
      )}
    </div>
  );
}

/** Every part of the total, one row each, with the traveler's edits inline. */
function Breakdown({
  tripId,
  budget,
  currency,
  extrasLoading,
  profileGaps,
  people,
}: {
  tripId: string;
  budget: BudgetSummary;
  currency: string;
  extrasLoading: boolean;
  profileGaps: ProfileGaps;
  people: Person[];
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [booking, setBooking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [bufferChoice, setBufferChoice] = useState<number | null>(null);
  const travelers = budget.travelers;

  function save(change: unknown, after?: () => void) {
    setError(null);
    startSaving(async () => {
      const result = await updateTripCosts(tripId, change);
      if (result.error) setError(result.error);
      else after?.();
    });
  }

  const bufferPercent = saving && bufferChoice !== null ? bufferChoice : budget.buffer.percent;

  return (
    <div>
      <h3 className="stat-label">What&apos;s in it</h3>
      <ul className="list-panels mt-2">
        <Row icon={Ticket} label="Stops in your plan" amount={formatMoneyRange(budget.stops, currency)}>
          <p className="text-xs text-fg-muted tabular-nums">
            {[
              `${budget.priced} priced`,
              budget.estimated > 0 && `${budget.estimated} estimated`,
              `${budget.free} free`,
              budget.unpriced > 0 && `${budget.unpriced} without a usable price`,
            ]
              .filter(Boolean)
              .join(", ")}
            {budget.childAges.length > 0 && " · children at child prices"}
          </p>
          <p className="text-xs text-fg-subtle">Edit a stop&apos;s price in the day plan below.</p>
        </Row>

        {budget.extras.length === 0 && extrasLoading && (
          <li className="flex items-center gap-3 px-3 py-3 text-fg-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Estimating getting there, your stay, getting around and meals…
          </li>
        )}

        {budget.extras.map((line) =>
          booking === line.id ? (
            <li key={line.id} className="px-3 py-3">
              <BookingForm
                tripId={tripId}
                itemKey={`cost:${line.id}`}
                label={line.label}
                booking={budget.payments.items.find((i) => i.itemKey === `cost:${line.id}`) ?? null}
                fallback={line.basis ?? line.estimate?.basis ?? null}
                kind="cost"
                currency={currency}
                travelers={travelers}
                nights={budget.nights}
                days={budget.byDay.length}
                people={people}
                onDone={() => setBooking(null)}
              />
            </li>
          ) : editing === line.id ? (
            <li key={line.id} className="px-3 py-3">
              <CostEditor
                title={line.label}
                custom={line.kind === "custom"}
                initialLabel={line.label}
                initial={line.source === "you" ? line.basis : null}
                fallback={line.estimate?.basis ?? null}
                kind={line.kind}
                currency={currency}
                saving={saving}
                onCancel={() => setEditing(null)}
                onSave={(label, basis) =>
                  save(
                    line.kind === "custom"
                      ? { type: "item", id: line.id, label, basis }
                      : { type: "override", id: line.id, basis },
                    () => setEditing(null),
                  )
                }
              />
            </li>
          ) : (
            <ExtraRow
              key={line.id}
              line={line}
              payment={budget.payments.items.find((i) => i.itemKey === `cost:${line.id}`)}
              onBook={() => {
                setEditing(null);
                setBooking(line.id);
              }}
              travelers={travelers}
              currency={currency}
              disabled={saving}
              profileGaps={profileGaps}
              onEdit={() => setEditing(line.id)}
              onExclude={() => save({ type: "override", id: line.id, basis: null })}
              onReset={() => save({ type: "reset", id: line.id })}
              onRemove={() => save({ type: "remove_item", id: line.id })}
            />
          ),
        )}

        {editing === "new" && (
          <li className="px-3 py-3">
            <CostEditor
              title="Add your own cost"
              custom
              initialLabel=""
              initial={null}
              fallback={null}
              kind="custom"
              currency={currency}
              saving={saving}
              onCancel={() => setEditing(null)}
              onSave={(label, basis) => save({ type: "item", id: null, label, basis }, () => setEditing(null))}
            />
          </li>
        )}

        {budget.cardFee && (
          <Row
            icon={CreditCard}
            label="Card fees"
            muted={budget.cardFee.percent === 0}
            amount={budget.cardFee.percent > 0 ? `≈ ${formatMoneyRange(budget.cardFee.total, currency)}` : "—"}
          >
            <p className="text-xs text-fg-muted tabular-nums">
              {budget.cardFee.percent > 0
                ? `${budget.cardFee.percent}% on ≈ ${formatMoneyRange(budget.cardFee.foreign, currency)} paid in other currencies`
                : profileGaps.cardFee
                  ? "Many cards charge 1–3% on spending in other currencies."
                  : "Your card has no fee on spending in other currencies."}
            </p>
            {profileGaps.cardFee && (
              <Link href="/profile" className="link mt-1 inline-block text-xs">
                Set your card&apos;s fee
              </Link>
            )}
          </Row>
        )}

        <Row
          icon={LifeBuoy}
          label="Buffer for surprises"
          amount={bufferPercent > 0 ? formatMoneyRange(budget.buffer.total, currency) : "None"}
        >
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Buffer percent">
            {BUFFERS.map((percent) => (
              <button
                key={percent}
                type="button"
                className="chip h-7 px-2.5 text-xs tabular-nums"
                aria-pressed={bufferPercent === percent}
                disabled={saving}
                onClick={() => {
                  setBufferChoice(percent);
                  save({ type: "buffer", percent });
                }}
              >
                {percent === 0 ? "None" : `${percent}%`}
              </button>
            ))}
          </div>
        </Row>

        <li className="flex items-baseline justify-between gap-3 bg-accent-soft px-3 py-3 text-accent-soft-fg">
          <span className="font-semibold">Total{travelers > 1 ? ` for ${travelers}` : ""}</span>
          <span className="text-right tabular-nums">
            <span className="font-semibold">≈ {formatMoneyRange(budget.total, currency)}</span>
            {travelers > 1 && (
              <span className="block text-xs text-fg-muted">≈ {formatMoneyRange(budget.perPerson, currency)} per person</span>
            )}
          </span>
        </li>
      </ul>

      {editing !== "new" && (
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden /> Add your own cost
        </button>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function Row({
  icon: Icon,
  label,
  amount,
  muted = false,
  tag,
  children,
}: {
  icon: LucideIcon;
  label: string;
  amount: string;
  muted?: boolean;
  tag?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 px-3 py-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-muted text-fg-muted">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className={`flex min-w-0 flex-wrap items-center gap-1.5 ${muted ? "text-fg-muted" : "font-medium"}`}>
            {label}
            {tag}
          </span>
          <span className={`shrink-0 tabular-nums ${muted ? "text-fg-subtle" : ""}`}>{amount}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

function ExtraRow({
  line,
  payment,
  travelers,
  currency,
  disabled,
  onEdit,
  onBook,
  onExclude,
  onReset,
  onRemove,
  profileGaps,
}: {
  line: ExtraLine;
  payment: PaymentItem | undefined;
  travelers: number;
  currency: string;
  disabled: boolean;
  profileGaps: ProfileGaps;
  onEdit: () => void;
  onBook: () => void;
  onExclude: () => void;
  onReset: () => void;
  onRemove: () => void;
}) {
  const estimated = line.source === "estimate";
  const booked = line.source === "booked";
  const counted = !line.off && line.basis !== null;
  const tag = line.off ? (
    <span className="badge h-5 text-[0.6875rem]">not counted</span>
  ) : booked ? (
    <span className="badge badge-success h-5 text-[0.6875rem]">booked</span>
  ) : estimated ? (
    line.basis && <span className="badge h-5 text-[0.6875rem]">estimate</span>
  ) : (
    <span className="badge badge-accent h-5 text-[0.6875rem]">yours</span>
  );
  const amount = line.total ? (estimated ? `≈ ${formatMoneyRange(line.total, currency)}` : formatMoneyRange(line.total, currency)) : "—";
  const perDay = estimated && (line.estimate?.days?.length ?? 0) > 1;
  const needsHome = line.kind === "getting_there" && estimated && !line.basis && profileGaps.homeAirport;
  const needsPassport = line.kind === "entry" && estimated && !line.basis && profileGaps.passport;
  const bookable = !DAY_TO_DAY_KINDS.has(line.kind);
  const statusTone = payment?.status === "overdue" ? "text-danger" : payment?.status === "paid" ? "text-success" : "text-fg-muted";

  return (
    <Row icon={KIND_ICON[line.kind]} label={line.label} amount={amount} muted={!counted} tag={tag}>
      {counted && line.basis && (
        <p className="text-xs text-fg-muted tabular-nums">
          {describeBasis(line.basis, estimated, travelers)}
          {perDay && " on average"}
        </p>
      )}
      {booked && payment && (
        <p className={`mt-0.5 text-xs tabular-nums ${statusTone}`}>
          {paymentStatus(payment)}
          {payment.confirmation && ` · #${payment.confirmation}`}
        </p>
      )}
      {line.note && (estimated || line.off) && <p className="mt-0.5 text-xs text-fg-subtle">{line.note}</p>}
      {line.basis && line.total === null && !line.off && (
        <p className="mt-0.5 text-xs text-warning">Can&apos;t convert {line.basis.currency} right now, so it isn&apos;t added.</p>
      )}

      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {booked ? (
          <button type="button" className="link" disabled={disabled} onClick={onBook}>
            Edit booking
          </button>
        ) : (
          <>
            {needsHome && (
              <Link href="/profile" className="link">
                Set your home airport
              </Link>
            )}
            {needsPassport && (
              <Link href="/profile" className="link">
                Set your passport country
              </Link>
            )}
            {bookable && !line.off && (
              <button type="button" className="link" disabled={disabled} onClick={onBook}>
                Mark as booked
              </button>
            )}
            <button type="button" className="link" disabled={disabled} onClick={onEdit}>
              {line.kind === "custom" || line.source === "you" ? "Edit" : line.basis ? "Use my own amount" : "Enter the cost"}
            </button>
            {line.kind === "custom" ? (
              <button type="button" className="link-muted" disabled={disabled} onClick={onRemove}>
                Remove
              </button>
            ) : (
              <>
                {!line.off && (line.basis || line.source === "you") && (
                  <button type="button" className="link-muted" disabled={disabled} onClick={onExclude}>
                    Don&apos;t count
                  </button>
                )}
                {line.source === "you" && (
                  <button type="button" className="link-muted" disabled={disabled} onClick={onReset}>
                    {line.off ? "Count it again" : "Back to the estimate"}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Row>
  );
}

const LIMIT_LABEL: Record<LimitKey, string> = {
  daily: "Daily total",
  food: "Food & drink",
  transport: "Transport",
  tickets: "Tickets",
  shopping: "Shopping",
  stay: "Stay",
  other: "Other",
};

/** "Day 2", "Days 1 and 2", "Days 1, 3 and 4". */
function daysText(days: number[]): string {
  if (days.length === 1) return `Day ${days[0]}`;
  return `Days ${days.slice(0, -1).join(", ")} and ${days.at(-1)}`;
}

/** "Day 2 may go ≈ ¥3,000 over your ¥15,000 daily limit", "Food ≈ ¥4,000 over your limit", "Food spending is over its limit". */
function limitSentence(check: LimitCheck, currency: string): string {
  const limit = formatMoneyExact(Math.round(check.limit), currency);
  if (check.spent.level === "over") {
    return check.key === "daily"
      ? `Spent over your ${limit} daily limit on ${daysText(check.spent.days).toLowerCase()}`
      : `${LIMIT_LABEL[check.key]} spending is over your ${limit} limit`;
  }
  const by = formatMoney(check.estimate.overBy, currency);
  const verb = check.estimate.level === "over" ? "goes" : "may go";
  return check.key === "daily"
    ? `${daysText(check.estimate.days)} ${check.estimate.days.length > 1 ? verb.replace("goes", "go") : verb} up to ≈ ${by} over your ${limit} daily limit`
    : `${LIMIT_LABEL[check.key]} ${verb} up to ≈ ${by} over your ${limit} limit`;
}

/** Ask the trip assistant to cut costs, for the whole trip, one day or one type of spending. */
function MakeCheaper({
  days,
  currency,
  open,
  onOpenChange: setOpen,
  onSend,
}: {
  days: number;
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (text: string) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [scope, setScope] = useState("trip");
  // Opened from the cost tile, the form can be below the fold.
  useEffect(() => {
    if (open) form.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [open]);
  const [target, setTarget] = useState("");

  if (!open) {
    return (
      <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen(true)}>
        <BadgePercent className="size-4" aria-hidden /> Make it cheaper
      </button>
    );
  }
  const scopes: [string, string][] = [
    ["trip", "the whole trip"],
    ...Array.from({ length: days }, (_, i): [string, string] => [`day-${i + 1}`, `day ${i + 1}`]),
    ["food", "food and drink"],
    ["tickets", "tickets and activities"],
    ["transport", "getting around"],
    ["shopping", "shopping"],
  ];
  return (
    <form
      ref={form}
      className="panel-muted scroll-mb-6 space-y-3 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const what = scopes.find(([key]) => key === scope)?.[1] ?? "the whole trip";
        const amount = Number(target.replace(/[,\s]/g, ""));
        const text =
          scope === "trip"
            ? "Make the trip cheaper."
            : scope.startsWith("day-")
              ? `Make ${what} cheaper.`
              : `Make the ${what} cheaper across the trip.`;
        onSend(
          `${text}${amount > 0 ? ` Aim to save about ${formatMoneyExact(amount, currency)}.` : ""} Keep the must-dos and the feel of the trip.`,
        );
        setOpen(false);
        setTarget("");
      }}
    >
      <p className="font-medium">Make it cheaper</p>
      <p className="text-xs text-fg-muted">
        The trip assistant swaps pricey stops for cheaper ones nearby and tells you what it saves. You can undo it in the
        chat.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="label">What</span>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="input w-auto">
            {scopes.map(([key, text]) => (
              <option key={key} value={key}>
                {text[0].toUpperCase() + text.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">Aim to save ({currency}, optional)</span>
          <input
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="e.g. 10000"
            className="input w-36 tabular-nums"
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary btn-sm">
          Ask the trip assistant
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Spending limits: a daily total, or per type of spending, checked against the estimate and what's spent. */
function Limits({
  tripId,
  checks,
  currency,
  homeCurrency,
}: {
  tripId: string;
  checks: LimitCheck[];
  currency: string;
  homeCurrency: string;
}) {
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState<LimitKey>("daily");
  const [amount, setAmount] = useState("");
  const [code, setCode] = useState(currency);
  const [per, setPer] = useState<CostBasis["per"]>("group");
  const [unit, setUnit] = useState<CostUnit>("day");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function save(change: unknown, after?: () => void) {
    setError(null);
    startSaving(async () => {
      const result = await updateTripCosts(tripId, change);
      if (result.error) setError(result.error);
      else after?.();
    });
  }

  return (
    <div>
      <h3 className="stat-label">Limits</h3>
      {checks.length === 0 && !adding && (
        <p className="mt-1 text-xs text-fg-muted">Set a daily limit, or a limit for food, tickets or shopping, to get a warning when the plan or your spending goes over.</p>
      )}
      {checks.length > 0 && (
        <ul className="mt-1">
          {checks.map((check) => {
            const bad = check.estimate.level !== "ok" || check.spent.level === "over";
            return (
              <li key={check.key} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                <span>
                  <span className="font-medium">{LIMIT_LABEL[check.key]}</span>{" "}
                  <span className="text-xs text-fg-muted tabular-nums">
                    {formatMoneyExact(check.basis.amount.max, check.basis.currency)}
                    {check.basis.per === "person" ? " per person" : " for everyone"}
                    {check.basis.unit === "day" ? " a day" : " for the trip"}
                  </span>
                  <span className={`block text-xs ${bad ? "text-danger" : "text-success"}`}>
                    {bad ? limitSentence(check, currency) : "The plan is within it"}
                  </span>
                </span>
                <button
                  type="button"
                  className="link-muted text-xs"
                  disabled={saving}
                  onClick={() => save({ type: "limit", key: check.key, basis: null })}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = Number(amount.replace(/[,\s]/g, ""));
            if (!Number.isFinite(value) || value <= 0) return setError("Enter an amount above zero.");
            save({ type: "limit", key, basis: { amount: value, currency: code, per, unit: key === "daily" ? "day" : unit } }, () => {
              setAdding(false);
              setAmount("");
            });
          }}
        >
          <div className="flex flex-wrap gap-2">
            <select value={key} onChange={(e) => setKey(e.target.value as LimitKey)} aria-label="Limit for" className="input w-auto">
              {(Object.keys(LIMIT_LABEL) as LimitKey[]).map((k) => (
                <option key={k} value={k}>
                  {LIMIT_LABEL[k]}
                </option>
              ))}
            </select>
            <input
              aria-label="Limit amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount"
              className="input w-28 tabular-nums"
            />
            <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Currency" className="input w-24">
              {[...new Set([currency, homeCurrency, ...CURRENCIES])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select value={per} onChange={(e) => setPer(e.target.value as CostBasis["per"])} aria-label="Who it's for" className="input w-auto">
              <option value="group">for everyone</option>
              <option value="person">per person</option>
            </select>
            {key !== "daily" && (
              <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label="How often" className="input w-auto">
                <option value="day">a day</option>
                <option value="trip">for the trip</option>
              </select>
            )}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
              {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              Set limit
            </button>
            <button type="button" disabled={saving} className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm mt-1" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Add a limit
        </button>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** What's booked and paid, what's due and when, and what isn't booked yet. */
function Payments({ budget, currency, stopNames }: { budget: BudgetSummary; currency: string; stopNames: Record<string, string> }) {
  const { payments } = budget;
  const items = payments.items.filter((i) => !i.removed);
  const overdue = items.filter((i) => i.status === "overdue");
  const due = items.filter((i) => i.status === "due");
  const beforeTrip = due.filter((i) => i.dayNumber === null);
  const paid = items.filter((i) => i.status === "paid");
  const removed = payments.items.filter((i) => i.removed);
  const name = (item: PaymentItem) => (item.kind === "stop" ? (stopNames[item.itemKey.slice(5)] ?? item.label) : item.label);

  const row = (item: PaymentItem) => (
    <li key={item.itemKey} className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="min-w-0">
        <span className="font-medium">{name(item)}</span>
        <span className={`block text-xs ${item.status === "overdue" ? "text-danger" : "text-fg-muted"}`}>
          {paymentStatus(item)}
          {item.method && ` · ${item.method}`}
          {item.confirmation && ` · #${item.confirmation}`}
        </span>
      </span>
      <span className="shrink-0 tabular-nums">{formatMoneyExact(item.total, item.basis.currency)}</span>
    </li>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Trip total" value={`≈ ${formatMoneyRange(budget.total, currency)}`} />
        <Stat label="Booked" value={formatMoney(payments.booked, currency)} />
        <Stat label="Paid so far" value={formatMoney(payments.paid, currency)} />
        <Stat label="Still to pay" value={`≈ ${formatMoneyRange(payments.toPay, currency)}`} />
      </div>

      {items.length === 0 && (
        <p className="text-fg-muted">
          Nothing booked yet. Use <span className="font-medium">Mark as booked</span> on a cost in the Estimate tab, or on
          a stop in the day plan, to track what you&apos;ve paid and what&apos;s due.
        </p>
      )}

      {overdue.length > 0 && (
        <Group title="Overdue" tone="text-danger">
          {overdue.map(row)}
        </Group>
      )}
      {beforeTrip.length > 0 && <Group title="Before you go">{beforeTrip.map(row)}</Group>}

      <Group title="During the trip">
        {budget.byDay.map(({ dayNumber }) => {
          const dues = due.filter((i) => i.dayNumber === dayNumber);
          const daily = payments.dayToDay.find((d) => d.dayNumber === dayNumber)?.total;
          return (
            <li key={dayNumber} className="py-1.5">
              <p className="stat-label">Day {dayNumber}</p>
              <ul>
                {dues.map(row)}
                {daily && daily.max > 0 && (
                  <li className="flex items-baseline justify-between gap-3 py-1 text-fg-muted">
                    <span>Day-to-day spending (stops, meals, getting around)</span>
                    <span className="shrink-0 tabular-nums">≈ {formatMoneyRange(daily, currency)}</span>
                  </li>
                )}
              </ul>
            </li>
          );
        })}
      </Group>

      {payments.notBooked.length > 0 && (
        <Group title="Not booked yet">
          {payments.notBooked.map((entry) => (
            <li key={entry.key} className="flex items-baseline justify-between gap-3 py-1.5">
              <span>{entry.label}</span>
              <span className="shrink-0 tabular-nums text-fg-muted">≈ {formatMoneyRange(entry.total, currency)}</span>
            </li>
          ))}
        </Group>
      )}

      {paid.length > 0 && <Group title="Paid">{paid.map(row)}</Group>}

      {removed.length > 0 && (
        <Group title="Bookings for stops no longer in the plan">
          {removed.map(row)}
          <li className="py-1 text-xs text-fg-subtle">Still counted in the total, since the money is spent.</li>
        </Group>
      )}
    </div>
  );
}

/** Spent so far against the estimate, the log, and who owes whom. */
function SpendingView({
  tripId,
  budget,
  spending,
  stopNames,
  onAdd,
  onEdit,
}: {
  tripId: string;
  budget: BudgetSummary;
  spending: SpendingSummary;
  stopNames: Record<string, string>;
  onAdd: () => void;
  onEdit: (expense: Expense) => void;
}) {
  const { currency } = spending;
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const name = (id: string) => spending.people.find((p) => p.id === id)?.name ?? "Former traveller";
  const adults = spending.people.filter((p) => !p.child);
  const over = spending.spent > budget.total.max;
  const home = budget.home;
  const days = new Map(budget.byDay.map((d) => [d.dayNumber, d]));

  function settle(transfer: SpendingSummary["transfers"][number]) {
    setError(null);
    startSaving(async () => {
      const result = await saveExpense(tripId, {
        id: null,
        kind: "settlement",
        dayNumber: null,
        label: `${name(transfer.from)} paid ${name(transfer.to)}`,
        category: "other",
        amount: Math.round(transfer.amount * 100) / 100,
        currency,
        activityId: null,
        paidBy: transfer.from,
        shares: { [transfer.to]: 1 },
        method: null,
        note: "",
      });
      if (result.error) setError(result.error);
    });
  }

  const groups = [...new Set(spending.expenses.map((e) => e.dayNumber))];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-bold tabular-nums">
            Spent {actual(spending.spent, currency)}
            <span className="text-sm font-normal text-fg-muted"> of ≈ {formatMoneyRange(budget.total, currency)}</span>
          </p>
          <p className="text-xs text-fg-subtle tabular-nums">
            {home && `≈ ${actual(spending.spent * home.rate, home.currency)} · `}
            Logged spending plus what&apos;s paid on bookings
          </p>
        </div>
        {spending.spent > 0 && (
          <span className={`badge ${over ? "badge-danger" : "badge-success"}`}>{over ? "Over the estimate" : "Within the estimate"}</span>
        )}
      </div>

      <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
        <Plus className="size-4" aria-hidden /> Add spending
      </button>

      {spending.limits.length > 0 && (
        <ul className="space-y-1">
          {spending.limits.map((check) => (
            <li
              key={check.key}
              className={`text-sm tabular-nums ${check.spent.level === "over" ? "text-danger" : "text-fg-muted"}`}
            >
              {check.key === "daily"
                ? `Daily limit ${actual(check.limit, currency)}: most spent in a day ${actual(check.spent.amount, currency)}${check.spent.days.length ? ` (over on day ${check.spent.days.join(", ")})` : ""}`
                : `${LIMIT_LABEL[check.key]} so far: ${actual(check.spent.amount, currency)} of your ${actual(check.limit, currency)} limit`}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="stat-label">By day</h3>
          <ul className="mt-2 space-y-2">
            {spending.beforeTrip > 0 && (
              <li className="flex justify-between gap-3 tabular-nums">
                <span className="text-fg-muted">Before the trip</span>
                <span>{actual(spending.beforeTrip, currency)}</span>
              </li>
            )}
            {spending.byDay.map((day) => (
              <li key={day.dayNumber}>
                <div className="flex justify-between gap-3 tabular-nums">
                  <span className="text-fg-muted">Day {day.dayNumber}</span>
                  <span>
                    {actual(day.spent, currency)}
                    <span className="text-xs text-fg-subtle"> / ≈ {formatMoneyRange(day.estimate, currency)}</span>
                  </span>
                </div>
                <Meter value={day.spent} max={day.estimate.max} />
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="stat-label">By type</h3>
          <ul className="mt-2 space-y-2">
            {spending.byCategory.map((entry) => (
              <li key={entry.category}>
                <div className="flex justify-between gap-3 tabular-nums">
                  <span className="text-fg-muted">{EXPENSE_LABEL[entry.category]}</span>
                  <span>
                    {actual(entry.spent, currency)}
                    <span className="text-xs text-fg-subtle"> / ≈ {formatMoneyRange(entry.estimate, currency)}</span>
                  </span>
                </div>
                <Meter value={entry.spent} max={entry.estimate.max} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      {adults.length > 1 && (
        <div>
          <h3 className="stat-label">Split</h3>
          <ul className="mt-2">
            {spending.balances.map((b) => (
              <li key={b.personId} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 tabular-nums">
                <span className="font-medium">{name(b.personId)}</span>
                <span className="text-xs text-fg-muted">
                  paid {actual(b.paid, currency)} · share {actual(b.share, currency)} ·{" "}
                  <span className={b.balance > 0.5 ? "text-success" : b.balance < -0.5 ? "text-danger" : ""}>
                    {b.balance > 0.5
                      ? `owed ${actual(b.balance, currency)}`
                      : b.balance < -0.5
                        ? `owes ${actual(-b.balance, currency)}`
                        : "square"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {spending.transfers.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {spending.transfers.map((t) => (
                <li key={`${t.from}-${t.to}`} className="panel-muted flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-medium">{name(t.from)}</span> pays{" "}
                    <span className="font-medium">{name(t.to)}</span>{" "}
                    <span className="tabular-nums">{formatMoneyExact(Math.round(t.amount), currency)}</span>
                  </span>
                  <button type="button" className="btn btn-soft btn-sm" disabled={saving} onClick={() => settle(t)}>
                    Mark as settled
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            spending.expenses.length > 0 && <p className="mt-2 text-sm text-fg-muted">Everyone&apos;s square.</p>
          )}
          <p className="mt-2 text-xs text-fg-subtle">
            Converted to {currency} at European Central Bank rates. The app only tracks who owes whom; no money moves.
          </p>
          {error && (
            <p role="alert" className="mt-1 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      )}

      <div>
        <h3 className="stat-label">Log</h3>
        {spending.expenses.length === 0 ? (
          <p className="mt-1 text-fg-muted">
            Nothing logged yet. Add what you spend as you go, or use <span className="font-medium">Log spending</span> on a
            stop.
          </p>
        ) : (
          groups.map((dayNumber) => (
            <div key={dayNumber ?? "before"} className="mt-2">
              <p className="text-xs font-semibold text-fg-subtle">
                {dayNumber === null ? "Before the trip" : `Day ${dayNumber}${days.get(dayNumber) ? "" : " (no longer in the plan)"}`}
              </p>
              <ul>
                {spending.expenses
                  .filter((e) => e.dayNumber === dayNumber)
                  .map((e) => {
                    const forWhom = Object.keys(e.shares).filter((id) => e.shares[id] > 0);
                    return (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => onEdit(e)}
                          className="list-row -mx-2 flex w-[calc(100%+1rem)] items-baseline justify-between gap-3 px-2 py-2 text-left"
                        >
                          <span className="min-w-0">
                            <span className="font-medium">{e.label}</span>
                            <span className="block text-xs text-fg-muted">
                              {e.kind === "settlement"
                                ? "Settle-up"
                                : [
                                    EXPENSE_LABEL[e.category],
                                    e.activityId && stopNames[e.activityId],
                                    adults.length > 1 && `${name(e.paidBy)} paid`,
                                    adults.length > 1 && forWhom.length < adults.length && `for ${forWhom.map(name).join(", ")}`,
                                    e.method,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums">{formatMoneyExact(e.amount, e.currency)}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))
        )}
        {spending.unconverted > 0 && (
          <p className="mt-2 text-xs text-warning">
            {spending.unconverted} entr{spending.unconverted === 1 ? "y" : "ies"} in a currency that can&apos;t be converted
            right now, so left out of the sums.
          </p>
        )}
      </div>
    </div>
  );
}

/** Real spending, shown to the unit rather than rounded like an estimate. */
function actual(amount: number, currency: string): string {
  return formatMoneyExact(Math.round(amount), currency);
}

function Meter({ value, max }: { value: number; max: number }) {
  if (max <= 0 && value <= 0) return null;
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div className="mt-1 h-1.5 rounded-full bg-surface-muted">
      <div className={`h-full rounded-full ${value > max ? "bg-danger" : "grad-fresh"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** How much cash to bring, by day: stops usually paid in cash and the cash share of daily spending. */
function CashView({ budget, currency, stopNames }: { budget: BudgetSummary; currency: string; stopNames: Record<string, string> }) {
  const { cash } = budget;
  if (cash.total.max <= 0) {
    return (
      <p className="text-fg-muted">
        Nothing in this plan is usually paid in cash.
        {cash.tip && ` ${cash.tip}`}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning">
          <Banknote className="size-5" aria-hidden />
        </span>
        <div>
          <p className="text-lg font-bold tabular-nums">Bring ≈ {formatMoneyRange(cash.total, currency)} in cash</p>
          <p className="text-xs text-fg-muted">
            {budget.travelers === 1 ? "For you" : budget.travelers === 2 ? "For both of you" : `For all ${budget.travelers} of you`},
            over the whole trip.
          </p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {cash.byDay.map((day) => (
          <li key={day.dayNumber} className="flex justify-between gap-3 tabular-nums">
            <span className="text-fg-muted">Day {day.dayNumber}</span>
            <span>{day.total.max > 0 ? `≈ ${formatMoneyRange(day.total, currency)}` : "—"}</span>
          </li>
        ))}
      </ul>
      {cash.stops.length > 0 && (
        <p className="text-sm">
          <span className="font-medium">Usually cash only: </span>
          {cash.stops
            .map((id) => stopNames[id])
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      {cash.tip && (
        <p className="panel-muted flex gap-2 px-3 py-2 text-sm">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {cash.tip}
        </p>
      )}
      <p className="text-xs text-fg-subtle">
        Counts cash-only stops, the usual cash share of meals, getting around and tips there, and cash bookings still to
        pay on the trip.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel-muted px-3 py-2">
      <p className="stat-label">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Group({ title, tone, children }: { title: string; tone?: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className={`stat-label ${tone ?? ""}`}>{title}</h3>
      <ul className="mt-1">{children}</ul>
    </div>
  );
}

/** Who's going: adults and each child's age, so children get child prices. */
function Travelers({
  tripId,
  travelers,
  childAges,
  names,
}: {
  tripId: string;
  travelers: number;
  childAges: number[];
  names: string[];
}) {
  const [editing, setEditing] = useState(false);
  const [adults, setAdults] = useState(Math.max(1, travelers - childAges.length));
  const custom = (list: string[]) => list.map((n, i) => (n === (i === 0 ? "You" : `Traveller ${i + 1}`) ? "" : n));
  const [nameList, setNameList] = useState(() => custom(names));
  const [ages, setAges] = useState(childAges);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const summary = [
    names.some((n, i) => n !== (i === 0 ? "You" : `Traveller ${i + 1}`))
      ? names.join(", ")
      : `${travelers - childAges.length} adult${travelers - childAges.length === 1 ? "" : "s"}`,
    childAges.length > 0 &&
      `${childAges.length === 1 ? "1 child" : `${childAges.length} children`} (${childAges.length === 1 ? "age" : "ages"} ${childAges.join(", ")})`,
  ]
    .filter(Boolean)
    .join(" · ");

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Users className="size-4 text-fg-muted" aria-hidden />
        <span>
          <span className="stat-label mr-2">Who&apos;s going</span>
          {summary}
        </span>
        <button type="button" className="link text-xs" onClick={() => setEditing(true)}>
          {childAges.length ? "Edit" : "Edit or add children"}
        </button>
      </div>
    );
  }

  return (
    <form
      className="panel-muted space-y-3 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startSaving(async () => {
          const result = await setTravelers(tripId, {
            adults,
            childAges: ages,
            names: Array.from({ length: adults }, (_, i) => nameList[i]?.trim() ?? ""),
          });
          if (result.error) setError(result.error);
          else setEditing(false);
        });
      }}
    >
      <p className="font-medium">Who&apos;s going</p>
      <label className="flex items-center gap-3">
        <span className="w-20 text-fg-muted">Adults</span>
        <input
          type="number"
          min={1}
          max={20}
          value={adults}
          onChange={(e) => setAdults(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
          className="input w-20 tabular-nums"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-20 text-fg-muted">Names</span>
        {Array.from({ length: adults }, (_, i) => (
          <input
            key={i}
            aria-label={`Name of adult ${i + 1}`}
            value={nameList[i] ?? ""}
            onChange={(e) => setNameList(Array.from({ length: adults }, (_, j) => (j === i ? e.target.value : (nameList[j] ?? ""))))}
            placeholder={i === 0 ? "You" : `Traveller ${i + 1}`}
            maxLength={40}
            className="input w-32"
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-20 text-fg-muted">Children</span>
        {ages.map((age, i) => (
          <span key={i} className="flex items-center gap-1">
            <select
              aria-label={`Age of child ${i + 1}`}
              value={age}
              onChange={(e) => setAges(ages.map((a, j) => (j === i ? Number(e.target.value) : a)))}
              className="input w-auto"
            >
              {Array.from({ length: 18 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? "under 1" : `${n} yr${n === 1 ? "" : "s"}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={`Remove child ${i + 1}`}
              onClick={() => setAges(ages.filter((_, j) => j !== i))}
              className="rounded-full p-1 text-fg-subtle hover:bg-surface hover:text-fg"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        {ages.length < 10 && (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setAges([...ages, 8])}>
            <Plus className="size-3.5" aria-hidden /> Add a child
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Save
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setAdults(Math.max(1, travelers - childAges.length));
            setAges(childAges);
            setNameList(custom(names));
          }}
          className="btn btn-ghost btn-sm"
        >
          Cancel
        </button>
      </div>
      <p className="text-xs text-fg-subtle">Changing who&apos;s going re-estimates the trip costs.</p>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

type BasisInput = { amount: number; currency: string; per: CostBasis["per"]; unit: CostUnit };

function CostEditor({
  title,
  custom,
  initialLabel,
  initial,
  fallback,
  kind,
  currency,
  saving,
  onSave,
  onCancel,
}: {
  title: string;
  custom: boolean;
  initialLabel: string;
  /** The traveler's current amount, if any. */
  initial: CostBasis | null;
  /** The estimate, for the placeholder and what it covers. */
  fallback: CostBasis | null;
  kind: ExtraKind;
  currency: string;
  saving: boolean;
  onSave: (label: string, basis: BasisInput) => void;
  onCancel: () => void;
}) {
  const start = initial ?? fallback;
  const [label, setLabel] = useState(initialLabel);
  const [amount, setAmount] = useState(initial ? String(initial.amount.max) : "");
  const [code, setCode] = useState(start?.currency ?? currency);
  const [per, setPer] = useState<CostBasis["per"]>(start?.per ?? DEFAULT_BASIS[kind].per);
  const [unit, setUnit] = useState<CostUnit>(start?.unit ?? DEFAULT_BASIS[kind].unit);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const value = Number(amount.replace(/[,\s]/g, ""));
        if (custom && !label.trim()) return setError("Give it a name.");
        if (!amount.trim() || !Number.isFinite(value) || value < 0) return setError("Enter an amount.");
        setError(null);
        onSave(label.trim(), { amount: value, currency: code, per, unit });
      }}
    >
      <p className="font-medium">{title}</p>
      {custom && (
        <input
          aria-label="What it's for"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What is it? e.g. Spa, souvenirs, travel insurance"
          maxLength={80}
          className="input w-full"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={fallback ? `e.g. ${Math.round(fallback.amount.max)}` : "Amount"}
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
        <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label="How often" className="input w-auto">
          <option value="trip">whole trip</option>
          <option value="day">each day</option>
          <option value="night">each night</option>
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Save
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className="btn btn-ghost btn-sm">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** The estimate's low–high range on a track, with a line where the budget is. */
function BudgetBar({
  total,
  target,
  currency,
  verdict,
  compact = false,
}: {
  total: Money;
  target: number;
  currency: string;
  verdict: Standing;
  /** A shorter caption, for the tile (the total is right above it). */
  compact?: boolean;
}) {
  const scale = Math.max(target, total.max) * 1.08 || 1;
  const pct = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
  const left = target - total.max;
  return (
    <div>
      <div className="relative h-2.5 rounded-full bg-surface-muted">
        <div className="absolute inset-y-0 left-0 rounded-full grad-fresh" style={{ width: pct(total.min) }} />
        <div
          className={`absolute inset-y-0 rounded-full ${verdict.bar}`}
          style={{ left: pct(total.min), width: `calc(${pct(total.max)} - ${pct(total.min)})` }}
        />
        <div className="absolute -inset-y-1 w-0.5 rounded-full bg-fg" style={{ left: pct(target) }} aria-hidden />
      </div>
      <p className="mt-2 text-xs text-fg-muted tabular-nums">
        {compact
          ? `Your budget ${formatMoney(target, currency)}`
          : `Trip ≈ ${formatMoneyRange(total, currency)} against your ${formatMoney(target, currency)}`}
        {left >= 0
          ? ` · about ${formatMoney(left, currency)} to spare${compact ? "" : " at the high end"}`
          : compact
            ? ` · up to ${formatMoney(-left, currency)} over`
            : ""}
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
