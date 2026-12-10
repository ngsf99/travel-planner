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
import { Fmt, useT } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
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

import { paymentStatus } from "@/lib/budget/payment-text";

import { BookingForm } from "./booking-form";
import type { ExpenseDraft } from "./expense-form";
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

/** The budget card's strings. */
type B = Dictionary["trip"]["budget"];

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
function standing(total: Money, target: number | null, b: B): Standing | null {
  if (target === null) return null;
  if (total.max <= target) return { label: b.standing.within, tone: "badge-success", bar: "bg-success" };
  if (total.min <= target) return { label: b.standing.may, tone: "badge-warning", bar: "bg-warning" };
  return { label: b.standing.over, tone: "badge-danger", bar: "bg-danger" };
}

/** "≈ ¥2,500–4,000 per person a day", "¥30,000 a night for everyone", "€90 for everyone". */
function describeBasis(basis: CostBasis, approx: boolean, travelers: number, b: B, locale: Locale): string {
  const value = approx
    ? `≈ ${formatMoneyRange(basis.amount, basis.currency, locale)}`
    : formatMoneyExact(basis.amount.max, basis.currency, locale);
  const forms = basis.per === "person" ? b.basis.person : travelers > 1 ? b.basis.everyone : b.basis.group;
  return fmt(forms[basis.unit], { value });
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const { currency } = budget;
  const statuses = [status, extrasStatus, stopsStatus];
  const loading = statuses.includes("loading");
  const error = statuses.find((s) => s && s !== "loading");

  if (!currency) {
    return (
      <section id="trip-costs" className="card flex flex-col gap-2 p-4" aria-live="polite">
        <p className="stat-label flex items-center gap-2">
          {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Wallet className="size-4" aria-hidden />}
          {b.estimatedCost}
        </p>
        <p className="text-fg-muted">{loading ? b.adding : (error ?? b.noPrices)}
        </p>
      </section>
    );
  }

  const target = budget.target?.inTripCurrency ?? null;
  const verdict = standing(budget.total, target, b);
  const home = budget.home;
  const wholeTrip = budget.extras.length > 0;
  const overLimits = (spending?.limits ?? []).filter((c) => c.estimate.level !== "ok" || c.spent.level === "over");

  // The parts of the total, biggest first.
  const lines: { key: string; icon: LucideIcon; label: string; total: Money }[] = [
    { key: "stops", icon: Ticket, label: b.stopsInPlan, total: budget.stops },
    ...budget.extras.flatMap((line) =>
      line.total && !line.off ? [{ key: line.id, icon: KIND_ICON[line.kind], label: line.label, total: line.total }] : [],
    ),
    ...(budget.cardFee && budget.cardFee.total.max > 0
      ? [{ key: "card-fee", icon: CreditCard, label: b.cardFeesAbroad, total: budget.cardFee.total }]
      : []),
    ...(budget.buffer.percent > 0
      ? [{ key: "buffer", icon: LifeBuoy, label: fmt(b.bufferLine, { percent: budget.buffer.percent }), total: budget.buffer.total }]
      : []),
  ]
    .filter((line) => line.total.max > 0)
    .sort((x, y) => y.total.max - x.total.max);

  const payments = budget.payments.items.filter((i) => !i.removed);
  const overdue = payments.filter((i) => i.status === "overdue").length;

  return (
    <section id="trip-costs" className="card flex flex-col p-4" aria-label={b.label}>
      <div className="flex items-center gap-2">
        <p className="stat-label flex min-w-0 flex-1 items-center gap-2">
          {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {b.estimatedCost}
        </p>
        {verdict && <span className={`badge shrink-0 ${verdict.tone}`}>{verdict.label}</span>}
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-bold tabular-nums">≈ {formatMoneyRange(budget.perPerson, currency, locale)}</span>
        <span className="text-sm text-fg-muted">{b.perPerson}</span>
      </p>
      <p className="mt-0.5 text-xs text-fg-subtle tabular-nums" aria-live="polite">
        {budget.travelers > 1 &&
          fmt(b.forCount, { amount: formatMoneyRange(budget.total, currency, locale), count: budget.travelers })}
        {home &&
          fmt(b.homePerPerson, {
            amount: formatMoneyRange(
              { min: budget.perPerson.min * home.rate, max: budget.perPerson.max * home.rate },
              home.currency,
            ),
          })}
        {extrasStatus === "loading"
          ? b.estimatingExtras
          : stopsStatus === "loading"
            ? b.estimatingMissing
            : wholeTrip
              ? b.wholeTrip
              : b.stopsOnly}
      </p>

      <div className="mt-3">
        {target !== null && verdict ? (
          <BudgetBar total={budget.total} target={target} currency={currency} verdict={verdict} compact />
        ) : (
          <p className="text-xs text-fg-muted">
            {budget.target ? fmt(b.cantConvert, { budget: budget.target.currency, currency }) : b.noBudget}
          </p>
        )}
      </div>

      {overLimits.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {overLimits.map((check) => limitSentence(check, currency, b, locale)).join(" · ")}
        </p>
      )}
      {savings !== null && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-xs">
          <span className="min-w-0 flex-1">
            {Math.abs(savings) < 1
              ? b.savingsNone
              : savings > 0
                ? fmt(b.savingsSaved, { amount: formatMoney(savings, currency, locale) })
                : fmt(b.savingsAdded, { amount: formatMoney(-savings, currency, locale) })}
          </span>
          <button type="button" className="link-muted" onClick={onDismissSavings}>
            {b.dismiss}
          </button>
        </p>
      )}

      {/* On phones the list waits in the details, so the day plan isn't pushed a screen down. */}
      <div className="hidden sm:block">
        <h3 className="mt-4 text-xs font-semibold text-fg-subtle">
          {budget.travelers > 1 ? fmt(b.biggestFor, { count: budget.travelers }) : b.biggest}
        </h3>
        <ul className="mt-1.5 space-y-1.5">
          {lines.slice(0, TILE_LINES).map(({ key, icon: Icon, label, total }) => (
            <li key={key} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon className="size-3.5 shrink-0 self-center text-fg-subtle" aria-hidden />
                <span className="truncate">{label}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatMoneyRange(total, currency, locale)}</span>
            </li>
          ))}
          {extrasStatus === "loading" && budget.extras.length === 0 && (
            <li className="flex items-center gap-2 text-xs text-fg-muted">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              {b.estimatingList}
            </li>
          )}
          {lines.length > TILE_LINES && (
            <li className="text-xs text-fg-subtle">{fmt(b.moreInDetails, { count: lines.length - TILE_LINES })}</li>
          )}
        </ul>

        {(budget.payments.booked > 0 || budget.cash.total.max > 0) && (
          <ul className="mt-3 space-y-1 text-xs text-fg-muted tabular-nums">
            {budget.payments.booked > 0 && (
              <li className="flex items-center gap-1.5">
                <CreditCard className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                <span>
                  {fmt(b.paidOfBooked, {
                    paid: formatMoney(budget.payments.paid, currency, locale),
                    booked: formatMoney(budget.payments.booked, currency, locale),
                  })}
                  {overdue > 0 && <span className="font-semibold text-danger">{fmt(b.overdueCount, { count: overdue })}</span>}
                </span>
              </li>
            )}
            {budget.cash.total.max > 0 && (
              <li className="flex items-center gap-1.5">
                <Banknote className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                {fmt(b.bringCash, { amount: formatMoneyRange(budget.cash.total, currency, locale) })}
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
          {b.details}
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={onMakeCheaper}>
          <BadgePercent className="size-4" aria-hidden /> {b.makeCheaper}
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const [tab, setTab] = useState<Tab>("estimate");
  const { currency } = budget;
  const statuses = [status, extrasStatus, stopsStatus];
  if (!currency) return null;

  const target = budget.target?.inTripCurrency ?? null;
  const verdict = standing(budget.total, target, b);
  // The form's "ask" closes it; opening it from the tile shows the Estimate tab it lives on.
  const shown = cheaperOpen ? "estimate" : tab;

  return (
    <div className="space-y-5">
      {target !== null && verdict && <BudgetBar total={budget.total} target={target} currency={currency} verdict={verdict} />}
      {budget.target && target === null && (
        <p className="text-xs text-fg-muted">{fmt(b.cantConvertLong, { budget: budget.target.currency, currency })}</p>
      )}

      <div role="tablist" aria-label={b.views} className="segmented">
        {(["estimate", "payments", "spending", "cash"] as const).map((value) => (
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
              {b.tabs[value]}
              {value === "payments" && budget.payments.items.some((i) => i.status === "overdue") && (
                <span className="ml-1 inline-block size-1.5 rounded-full bg-danger align-middle" aria-label={b.overduePayments} />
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
              <h3 className="stat-label">{b.perPersonByDay}</h3>
              <ul className="mt-2 space-y-1.5">
                {budget.byDay.map((day) => (
                  <li key={day.dayNumber} className="flex justify-between gap-3 tabular-nums">
                    <span className="text-fg-muted">{fmt(b.day, { day: day.dayNumber })}</span>
                    <span>{day.perPerson.max > 0 ? formatMoneyRange(day.perPerson, currency, locale) : b.free}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-xs text-fg-subtle">{b.byDayNote}</p>
            </div>
            {budget.byCategory.length > 0 && (
              <div>
                <h3 className="stat-label">{b.stopsByType}</h3>
                <ul className="mt-2 space-y-1.5">
                  {budget.byCategory.map(({ category, total }) => {
                    const meta = CATEGORY[category];
                    const Icon = meta.icon;
                    return (
                      <li key={category} className="flex items-center justify-between gap-3 tabular-nums">
                        <span className="flex items-center gap-1.5 text-fg-muted">
                          <Icon className="size-3.5" aria-hidden /> {t.trip.categories[category]}
                        </span>
                        <span>{formatMoneyRange(total, currency, locale)}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1.5 text-xs text-fg-subtle">
                  {budget.travelers === 1
                    ? b.forYou
                    : budget.travelers === 2
                      ? b.forBoth
                      : fmt(b.forAll, { count: budget.travelers })}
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
          <Download className="size-4" aria-hidden /> {b.download}
        </a>
        <Link href={`/trips/${tripId}/budget`} className="btn btn-ghost btn-sm">
          <Printer className="size-4" aria-hidden /> {b.print}
        </Link>
      </div>

      <p className="hint">
        {b.disclaimer}
        {budget.ratesDate && fmt(b.rates, { date: budget.ratesDate })}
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const bd = b.breakdown;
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
      <h3 className="stat-label">{bd.title}</h3>
      <ul className="list-panels mt-2">
        <Row icon={Ticket} label={b.stopsInPlan} amount={formatMoneyRange(budget.stops, currency, locale)}>
          <p className="text-xs text-fg-muted tabular-nums">
            {[
              fmt(bd.priced, { count: budget.priced }),
              budget.estimated > 0 && fmt(bd.estimated, { count: budget.estimated }),
              fmt(bd.free, { count: budget.free }),
              budget.unpriced > 0 && fmt(bd.unpriced, { count: budget.unpriced }),
            ]
              .filter(Boolean)
              .join(t.common.listSep)}
            {budget.childAges.length > 0 && bd.childPrices}
          </p>
          <p className="text-xs text-fg-subtle">{bd.editInPlan}</p>
        </Row>

        {budget.extras.length === 0 && extrasLoading && (
          <li className="flex items-center gap-3 px-3 py-3 text-fg-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            {b.estimatingList}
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
              title={bd.addOwn}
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
            label={bd.cardFees}
            muted={budget.cardFee.percent === 0}
            amount={budget.cardFee.percent > 0 ? `≈ ${formatMoneyRange(budget.cardFee.total, currency, locale)}` : "—"}
          >
            <p className="text-xs text-fg-muted tabular-nums">
              {budget.cardFee.percent > 0
                ? fmt(bd.cardFeeOn, {
                    percent: budget.cardFee.percent,
                    amount: formatMoneyRange(budget.cardFee.foreign, currency, locale),
                  })
                : profileGaps.cardFee
                  ? bd.cardFeeTypical
                  : bd.cardFeeNone}
            </p>
            {profileGaps.cardFee && (
              <Link href="/profile" className="link mt-1 inline-block text-xs">
                {bd.setCardFee}
              </Link>
            )}
          </Row>
        )}

        <Row
          icon={LifeBuoy}
          label={bd.buffer}
          amount={bufferPercent > 0 ? formatMoneyRange(budget.buffer.total, currency, locale) : bd.none}
        >
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={bd.bufferPercent}>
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
                {percent === 0 ? bd.none : `${percent}%`}
              </button>
            ))}
          </div>
        </Row>

        <li className="flex items-baseline justify-between gap-3 bg-accent-soft px-3 py-3 text-accent-soft-fg">
          <span className="font-semibold">{travelers > 1 ? fmt(bd.totalFor, { count: travelers }) : bd.total}</span>
          <span className="text-right tabular-nums">
            <span className="font-semibold">≈ {formatMoneyRange(budget.total, currency, locale)}</span>
            {travelers > 1 && (
              <span className="block text-xs text-fg-muted">
                {fmt(bd.perPerson, { amount: formatMoneyRange(budget.perPerson, currency, locale) })}
              </span>
            )}
          </span>
        </li>
      </ul>

      {editing !== "new" && (
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden /> {bd.addOwn}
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const l = b.line;
  const estimated = line.source === "estimate";
  const booked = line.source === "booked";
  const counted = !line.off && line.basis !== null;
  const tag = line.off ? (
    <span className="badge h-5 text-[0.6875rem]">{l.notCounted}</span>
  ) : booked ? (
    <span className="badge badge-success h-5 text-[0.6875rem]">{l.booked}</span>
  ) : estimated ? (
    line.basis && <span className="badge h-5 text-[0.6875rem]">{l.estimate}</span>
  ) : (
    <span className="badge badge-accent h-5 text-[0.6875rem]">{l.yours}</span>
  );
  const amount = line.total ? (estimated ? `≈ ${formatMoneyRange(line.total, currency, locale)}` : formatMoneyRange(line.total, currency, locale)) : "—";
  const perDay = estimated && (line.estimate?.days?.length ?? 0) > 1;
  const needsHome = line.kind === "getting_there" && estimated && !line.basis && profileGaps.homeAirport;
  const needsPassport = line.kind === "entry" && estimated && !line.basis && profileGaps.passport;
  const bookable = !DAY_TO_DAY_KINDS.has(line.kind);
  const statusTone = payment?.status === "overdue" ? "text-danger" : payment?.status === "paid" ? "text-success" : "text-fg-muted";

  return (
    <Row icon={KIND_ICON[line.kind]} label={line.label} amount={amount} muted={!counted} tag={tag}>
      {counted && line.basis && (
        <p className="text-xs text-fg-muted tabular-nums">
          {describeBasis(line.basis, estimated, travelers, b, locale)}
          {perDay && l.onAverage}
        </p>
      )}
      {booked && payment && (
        <p className={`mt-0.5 text-xs tabular-nums ${statusTone}`}>
          {paymentStatus(payment, t, locale)}
          {payment.confirmation && ` · #${payment.confirmation}`}
        </p>
      )}
      {line.note && (estimated || line.off) && <p className="mt-0.5 text-xs text-fg-subtle">{line.note}</p>}
      {line.basis && line.total === null && !line.off && (
        <p className="mt-0.5 text-xs text-warning">{fmt(l.cantConvert, { currency: line.basis.currency })}</p>
      )}

      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {booked ? (
          <button type="button" className="link" disabled={disabled} onClick={onBook}>
            {l.editBooking}
          </button>
        ) : (
          <>
            {needsHome && (
              <Link href="/profile" className="link">
                {l.setHomeAirport}
              </Link>
            )}
            {needsPassport && (
              <Link href="/profile" className="link">
                {l.setPassport}
              </Link>
            )}
            {bookable && !line.off && (
              <button type="button" className="link" disabled={disabled} onClick={onBook}>
                {l.markBooked}
              </button>
            )}
            <button type="button" className="link" disabled={disabled} onClick={onEdit}>
              {line.kind === "custom" || line.source === "you" ? l.edit : line.basis ? l.useOwn : l.enterCost}
            </button>
            {line.kind === "custom" ? (
              <button type="button" className="link-muted" disabled={disabled} onClick={onRemove}>
                {l.remove}
              </button>
            ) : (
              <>
                {!line.off && (line.basis || line.source === "you") && (
                  <button type="button" className="link-muted" disabled={disabled} onClick={onExclude}>
                    {l.dontCount}
                  </button>
                )}
                {line.source === "you" && (
                  <button type="button" className="link-muted" disabled={disabled} onClick={onReset}>
                    {line.off ? l.countAgain : l.backToEstimate}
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

/** The limit keys in form order. Labels: `t.trip.budget.limits.keys`. */
const LIMIT_KEYS: LimitKey[] = ["daily", "food", "transport", "tickets", "shopping", "stay", "other"];

/** "Day 2", "Days 1 and 2", "Days 1, 3 and 4". */
function daysText(days: number[], b: B): string {
  const w = b.limits;
  if (days.length === 1) return fmt(w.oneDay, { day: days[0] });
  return fmt(w.manyDays, { list: days.slice(0, -1).join(w.daySep), last: days.at(-1) ?? "" });
}

/** "Day 2 may go ≈ ¥3,000 over your ¥15,000 daily limit", "Food ≈ ¥4,000 over your limit", "Food spending is over its limit". */
function limitSentence(check: LimitCheck, currency: string, b: B, locale: Locale): string {
  const w = b.limits;
  const limit = formatMoneyExact(Math.round(check.limit), currency, locale);
  const type = w.keys[check.key];
  if (check.spent.level === "over") {
    return check.key === "daily"
      ? fmt(w.spentOverDaily, { limit, days: daysText(check.spent.days, b).toLowerCase() })
      : fmt(w.spentOverType, { type, limit });
  }
  const by = formatMoney(check.estimate.overBy, currency, locale);
  const over = check.estimate.level === "over";
  if (check.key !== "daily") return fmt(over ? w.typeOver : w.typeMay, { type, by, limit });
  const days = daysText(check.estimate.days, b);
  const form = !over ? w.dailyMay : check.estimate.days.length > 1 ? w.dailyOverMany : w.dailyOverOne;
  return fmt(form, { days, by, limit });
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
  const { t, locale } = useT();
  const c = t.trip.budget.cheaper;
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
        <BadgePercent className="size-4" aria-hidden /> {c.title}
      </button>
    );
  }
  const types = ["food", "tickets", "transport", "shopping"] as const;
  const scopes: [string, string][] = [
    ["trip", c.options.trip],
    ...Array.from({ length: days }, (_, i): [string, string] => [`day-${i + 1}`, fmt(c.options.day, { day: i + 1 })]),
    ...types.map((type): [string, string] => [type, c.options[type]]),
  ];
  return (
    <form
      ref={form}
      className="panel-muted scroll-mb-6 space-y-3 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const amount = Number(target.replace(/[,\s]/g, ""));
        const type = types.find((key) => key === scope);
        const text = type
          ? fmt(c.msgType, { what: c.msgWhat[type] })
          : scope.startsWith("day-")
            ? fmt(c.msgDay, { day: scope.slice(4) })
            : c.msgTrip;
        const save = amount > 0 ? fmt(c.msgSave, { amount: formatMoneyExact(amount, currency, locale) }) : "";
        onSend(`${text}${save}${c.msgKeep}`);
        setOpen(false);
        setTarget("");
      }}
    >
      <p className="font-medium">{c.title}</p>
      <p className="text-xs text-fg-muted">{c.lead}</p>
      <div className="flex flex-wrap gap-2">
        <label className="space-y-1">
          <span className="label">{c.what}</span>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="input w-auto">
            {scopes.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="label">{fmt(c.aim, { currency })}</span>
          <input
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={c.aimPlaceholder}
            className="input w-36 tabular-nums"
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary btn-sm">
          {c.ask}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          {t.trip.booking.cancel}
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const w = b.limits;
  const bk = t.trip.booking;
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
      <h3 className="stat-label">{w.title}</h3>
      {checks.length === 0 && !adding && <p className="mt-1 text-xs text-fg-muted">{w.empty}</p>}
      {checks.length > 0 && (
        <ul className="mt-1">
          {checks.map((check) => {
            const bad = check.estimate.level !== "ok" || check.spent.level === "over";
            return (
              <li key={check.key} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                <span>
                  <span className="font-medium">{w.keys[check.key]}</span>{" "}
                  <span className="text-xs text-fg-muted tabular-nums">
                    {fmt(w.basis[check.basis.per][check.basis.unit === "day" ? "day" : "trip"], {
                      amount: formatMoneyExact(check.basis.amount.max, check.basis.currency, locale),
                    })}
                  </span>
                  <span className={`block text-xs ${bad ? "text-danger" : "text-success"}`}>
                    {bad ? limitSentence(check, currency, b, locale) : w.within}
                  </span>
                </span>
                <button
                  type="button"
                  className="link-muted text-xs"
                  disabled={saving}
                  onClick={() => save({ type: "limit", key: check.key, basis: null })}
                >
                  {w.remove}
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
            if (!Number.isFinite(value) || value <= 0) return setError(w.needAmount);
            save({ type: "limit", key, basis: { amount: value, currency: code, per, unit: key === "daily" ? "day" : unit } }, () => {
              setAdding(false);
              setAmount("");
            });
          }}
        >
          <div className="flex flex-wrap gap-2">
            <select value={key} onChange={(e) => setKey(e.target.value as LimitKey)} aria-label={w.limitFor} className="input w-auto">
              {LIMIT_KEYS.map((k) => (
                <option key={k} value={k}>
                  {w.keys[k]}
                </option>
              ))}
            </select>
            <input
              aria-label={w.limitAmount}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={bk.amount}
              className="input w-28 tabular-nums"
            />
            <select value={code} onChange={(e) => setCode(e.target.value)} aria-label={bk.currency} className="input w-24">
              {[...new Set([currency, homeCurrency, ...CURRENCIES])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select value={per} onChange={(e) => setPer(e.target.value as CostBasis["per"])} aria-label={bk.whoFor} className="input w-auto">
              <option value="group">{bk.forEveryone}</option>
              <option value="person">{bk.perPerson}</option>
            </select>
            {key !== "daily" && (
              <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label={bk.howOften} className="input w-auto">
                <option value="day">{w.aDay}</option>
                <option value="trip">{w.forTrip}</option>
              </select>
            )}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
              {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {w.set}
            </button>
            <button type="button" disabled={saving} className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
              {bk.cancel}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm mt-1" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> {w.add}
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const w = b.payments;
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
          {paymentStatus(item, t, locale)}
          {item.method && ` · ${t.trip.booking[item.method]}`}
          {item.confirmation && ` · #${item.confirmation}`}
        </span>
      </span>
      <span className="shrink-0 tabular-nums">{formatMoneyExact(item.total, item.basis.currency, locale)}</span>
    </li>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={w.tripTotal} value={`≈ ${formatMoneyRange(budget.total, currency, locale)}`} />
        <Stat label={w.booked} value={formatMoney(payments.booked, currency, locale)} />
        <Stat label={w.paidSoFar} value={formatMoney(payments.paid, currency, locale)} />
        <Stat label={w.stillToPay} value={`≈ ${formatMoneyRange(payments.toPay, currency, locale)}`} />
      </div>

      {items.length === 0 && (
        <p className="text-fg-muted">
          <Fmt template={w.nothing} vars={{ action: <span className="font-medium">{b.line.markBooked}</span> }} />
        </p>
      )}

      {overdue.length > 0 && (
        <Group title={w.overdue} tone="text-danger">
          {overdue.map(row)}
        </Group>
      )}
      {beforeTrip.length > 0 && <Group title={w.beforeYouGo}>{beforeTrip.map(row)}</Group>}

      <Group title={w.during}>
        {budget.byDay.map(({ dayNumber }) => {
          const dues = due.filter((i) => i.dayNumber === dayNumber);
          const daily = payments.dayToDay.find((d) => d.dayNumber === dayNumber)?.total;
          return (
            <li key={dayNumber} className="py-1.5">
              <p className="stat-label">{fmt(b.day, { day: dayNumber })}</p>
              <ul>
                {dues.map(row)}
                {daily && daily.max > 0 && (
                  <li className="flex items-baseline justify-between gap-3 py-1 text-fg-muted">
                    <span>{w.dayToDay}</span>
                    <span className="shrink-0 tabular-nums">≈ {formatMoneyRange(daily, currency, locale)}</span>
                  </li>
                )}
              </ul>
            </li>
          );
        })}
      </Group>

      {payments.notBooked.length > 0 && (
        <Group title={w.notBooked}>
          {payments.notBooked.map((entry) => (
            <li key={entry.key} className="flex items-baseline justify-between gap-3 py-1.5">
              <span>{entry.label}</span>
              <span className="shrink-0 tabular-nums text-fg-muted">≈ {formatMoneyRange(entry.total, currency, locale)}</span>
            </li>
          ))}
        </Group>
      )}

      {paid.length > 0 && <Group title={w.paid}>{paid.map(row)}</Group>}

      {removed.length > 0 && (
        <Group title={w.removed}>
          {removed.map(row)}
          <li className="py-1 text-xs text-fg-subtle">{w.removedNote}</li>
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const w = b.spending;
  const { currency } = spending;
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const name = (id: string) => spending.people.find((p) => p.id === id)?.name ?? w.formerTraveller;
  const actual = (amount: number, code: string) => formatMoneyExact(Math.round(amount), code, locale);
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
        label: fmt(w.settleLabel, { from: name(transfer.from), to: name(transfer.to) }),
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
            {fmt(w.spent, { amount: actual(spending.spent, currency) })}
            <span className="text-sm font-normal text-fg-muted">
              {fmt(w.ofEstimate, { amount: formatMoneyRange(budget.total, currency, locale) })}
            </span>
          </p>
          <p className="text-xs text-fg-subtle tabular-nums">
            {home && `≈ ${actual(spending.spent * home.rate, home.currency)} · `}
            {w.logged}
          </p>
        </div>
        {spending.spent > 0 && (
          <span className={`badge ${over ? "badge-danger" : "badge-success"}`}>{over ? w.overEstimate : w.withinEstimate}</span>
        )}
      </div>

      <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
        <Plus className="size-4" aria-hidden /> {w.add}
      </button>

      {spending.limits.length > 0 && (
        <ul className="space-y-1">
          {spending.limits.map((check) => (
            <li
              key={check.key}
              className={`text-sm tabular-nums ${check.spent.level === "over" ? "text-danger" : "text-fg-muted"}`}
            >
              {check.key === "daily"
                ? fmt(w.dailyLimit, { limit: actual(check.limit, currency), amount: actual(check.spent.amount, currency) }) +
                  (check.spent.days.length ? fmt(w.overOnDays, { days: check.spent.days.join(b.limits.daySep) }) : "")
                : fmt(w.typeSoFar, {
                    type: b.limits.keys[check.key],
                    amount: actual(check.spent.amount, currency),
                    limit: actual(check.limit, currency),
                  })}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="stat-label">{w.byDay}</h3>
          <ul className="mt-2 space-y-2">
            {spending.beforeTrip > 0 && (
              <li className="flex justify-between gap-3 tabular-nums">
                <span className="text-fg-muted">{w.beforeTrip}</span>
                <span>{actual(spending.beforeTrip, currency)}</span>
              </li>
            )}
            {spending.byDay.map((day) => (
              <li key={day.dayNumber}>
                <div className="flex justify-between gap-3 tabular-nums">
                  <span className="text-fg-muted">{fmt(b.day, { day: day.dayNumber })}</span>
                  <span>
                    {actual(day.spent, currency)}
                    <span className="text-xs text-fg-subtle"> / ≈ {formatMoneyRange(day.estimate, currency, locale)}</span>
                  </span>
                </div>
                <Meter value={day.spent} max={day.estimate.max} />
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="stat-label">{w.byType}</h3>
          <ul className="mt-2 space-y-2">
            {spending.byCategory.map((entry) => (
              <li key={entry.category}>
                <div className="flex justify-between gap-3 tabular-nums">
                  <span className="text-fg-muted">{t.trip.expense.categories[entry.category]}</span>
                  <span>
                    {actual(entry.spent, currency)}
                    <span className="text-xs text-fg-subtle"> / ≈ {formatMoneyRange(entry.estimate, currency, locale)}</span>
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
          <h3 className="stat-label">{w.split}</h3>
          <ul className="mt-2">
            {spending.balances.map((row) => (
              <li key={row.personId} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 tabular-nums">
                <span className="font-medium">{name(row.personId)}</span>
                <span className="text-xs text-fg-muted">
                  {fmt(w.paidShare, { paid: actual(row.paid, currency), share: actual(row.share, currency) })}
                  <span className={row.balance > 0.5 ? "text-success" : row.balance < -0.5 ? "text-danger" : ""}>
                    {row.balance > 0.5
                      ? fmt(w.owed, { amount: actual(row.balance, currency) })
                      : row.balance < -0.5
                        ? fmt(w.owes, { amount: actual(-row.balance, currency) })
                        : w.square}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {spending.transfers.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {spending.transfers.map((transfer) => (
                <li
                  key={`${transfer.from}-${transfer.to}`}
                  className="panel-muted flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <span>
                    <Fmt
                      template={w.pays}
                      vars={{
                        from: <span className="font-medium">{name(transfer.from)}</span>,
                        to: <span className="font-medium">{name(transfer.to)}</span>,
                        amount: <span className="tabular-nums">{actual(transfer.amount, currency)}</span>,
                      }}
                    />
                  </span>
                  <button type="button" className="btn btn-soft btn-sm" disabled={saving} onClick={() => settle(transfer)}>
                    {w.markSettled}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            spending.expenses.length > 0 && <p className="mt-2 text-sm text-fg-muted">{w.allSquare}</p>
          )}
          <p className="mt-2 text-xs text-fg-subtle">{fmt(w.converted, { currency })}</p>
          {error && (
            <p role="alert" className="mt-1 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      )}

      <div>
        <h3 className="stat-label">{w.log}</h3>
        {spending.expenses.length === 0 ? (
          <p className="mt-1 text-fg-muted">
            <Fmt template={w.nothing} vars={{ action: <span className="font-medium">{w.logSpending}</span> }} />
          </p>
        ) : (
          groups.map((dayNumber) => (
            <div key={dayNumber ?? "before"} className="mt-2">
              <p className="text-xs font-semibold text-fg-subtle">
                {dayNumber === null
                  ? w.beforeTrip
                  : `${fmt(b.day, { day: dayNumber })}${days.get(dayNumber) ? "" : w.dayGone}`}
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
                                ? w.settleUp
                                : [
                                    t.trip.expense.categories[e.category],
                                    e.activityId && stopNames[e.activityId],
                                    adults.length > 1 && fmt(w.paidBy, { name: name(e.paidBy) }),
                                    adults.length > 1 &&
                                      forWhom.length < adults.length &&
                                      fmt(w.forWhom, { names: forWhom.map(name).join(t.common.listSep) }),
                                    e.method && t.trip.booking[e.method],
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums">{formatMoneyExact(e.amount, e.currency, locale)}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))
        )}
        {spending.unconverted > 0 && (
          <p className="mt-2 text-xs text-warning">{plural(locale, w.unconverted, spending.unconverted)}</p>
        )}
      </div>
    </div>
  );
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
  const { t, locale } = useT();
  const b = t.trip.budget;
  const w = b.cash;
  const { cash } = budget;
  if (cash.total.max <= 0) {
    return (
      <p className="text-fg-muted">
        {w.none}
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
          <p className="text-lg font-bold tabular-nums">{fmt(w.bring, { amount: formatMoneyRange(cash.total, currency, locale) })}</p>
          <p className="text-xs text-fg-muted">
            {budget.travelers === 1
              ? w.forYou
              : budget.travelers === 2
                ? w.forBoth
                : fmt(w.forAll, { count: budget.travelers })}
          </p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {cash.byDay.map((day) => (
          <li key={day.dayNumber} className="flex justify-between gap-3 tabular-nums">
            <span className="text-fg-muted">{fmt(b.day, { day: day.dayNumber })}</span>
            <span>{day.total.max > 0 ? `≈ ${formatMoneyRange(day.total, currency, locale)}` : "—"}</span>
          </li>
        ))}
      </ul>
      {cash.stops.length > 0 && (
        <p className="text-sm">
          <span className="font-medium">{w.cashOnly}</span>
          {cash.stops
            .map((id) => stopNames[id])
            .filter(Boolean)
            .join(t.common.listSep)}
        </p>
      )}
      {cash.tip && (
        <p className="panel-muted flex gap-2 px-3 py-2 text-sm">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {cash.tip}
        </p>
      )}
      <p className="text-xs text-fg-subtle">{w.note}</p>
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
  const { t, locale } = useT();
  const w = t.trip.budget.travelers;
  const [editing, setEditing] = useState(false);
  const [adults, setAdults] = useState(Math.max(1, travelers - childAges.length));
  // Unnamed travelers get a default name on the server ("You", "Traveller 2"); those aren't
  // the traveler's own, so the form shows them as empty.
  const placeholder = (i: number) => (i === 0 ? w.you : fmt(w.traveller, { n: i + 1 }));
  const isDefault = (n: string, i: number) => n === placeholder(i) || n === (i === 0 ? "You" : `Traveller ${i + 1}`);
  const custom = (list: string[]) => list.map((n, i) => (isDefault(n, i) ? "" : n));
  const [nameList, setNameList] = useState(() => custom(names));
  const [ages, setAges] = useState(childAges);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const summary = [
    names.some((n, i) => !isDefault(n, i))
      ? names.join(t.common.listSep)
      : plural(locale, t.trips.adults, travelers - childAges.length),
    childAges.length > 0 && plural(locale, w.children, childAges.length, { ages: childAges.join(t.common.listSep) }),
  ]
    .filter(Boolean)
    .join(" · ");

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Users className="size-4 text-fg-muted" aria-hidden />
        <span>
          <span className="stat-label mr-2">{w.whosGoing}</span>
          {summary}
        </span>
        <button type="button" className="link text-xs" onClick={() => setEditing(true)}>
          {childAges.length ? w.edit : w.editOrAdd}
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
      <p className="font-medium">{w.whosGoing}</p>
      <label className="flex items-center gap-3">
        <span className="w-20 text-fg-muted">{w.adults}</span>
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
        <span className="w-20 text-fg-muted">{w.names}</span>
        {Array.from({ length: adults }, (_, i) => (
          <input
            key={i}
            aria-label={fmt(w.nameOf, { n: i + 1 })}
            value={nameList[i] ?? ""}
            onChange={(e) => setNameList(Array.from({ length: adults }, (_, j) => (j === i ? e.target.value : (nameList[j] ?? ""))))}
            placeholder={placeholder(i)}
            maxLength={40}
            className="input w-32"
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-20 text-fg-muted">{w.childrenLabel}</span>
        {ages.map((age, i) => (
          <span key={i} className="flex items-center gap-1">
            <select
              aria-label={fmt(w.ageOf, { n: i + 1 })}
              value={age}
              onChange={(e) => setAges(ages.map((a, j) => (j === i ? Number(e.target.value) : a)))}
              className="input w-auto"
            >
              {Array.from({ length: 18 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? w.under1 : plural(locale, w.years, n)}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={fmt(w.removeChild, { n: i + 1 })}
              onClick={() => setAges(ages.filter((_, j) => j !== i))}
              className="rounded-full p-1 text-fg-subtle hover:bg-surface hover:text-fg"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        {ages.length < 10 && (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setAges([...ages, 8])}>
            <Plus className="size-3.5" aria-hidden /> {w.addChild}
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {w.save}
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
          {w.cancel}
        </button>
      </div>
      <p className="text-xs text-fg-subtle">{w.reestimate}</p>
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
  const { t } = useT();
  const w = t.trip.budget.editor;
  const bk = t.trip.booking;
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
        if (custom && !label.trim()) return setError(w.needName);
        if (!amount.trim() || !Number.isFinite(value) || value < 0) return setError(w.needAmount);
        setError(null);
        onSave(label.trim(), { amount: value, currency: code, per, unit });
      }}
    >
      <p className="font-medium">{title}</p>
      {custom && (
        <input
          aria-label={w.whatFor}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={w.whatPlaceholder}
          maxLength={80}
          className="input w-full"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={bk.amount}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={fallback ? fmt(w.eg, { amount: Math.round(fallback.amount.max) }) : bk.amount}
          className="input w-32 tabular-nums"
          autoFocus
        />
        <select value={code} onChange={(e) => setCode(e.target.value)} aria-label={bk.currency} className="input w-24">
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={per}
          onChange={(e) => setPer(e.target.value as CostBasis["per"])}
          aria-label={bk.whoFor}
          className="input w-auto"
        >
          <option value="person">{bk.perPerson}</option>
          <option value="group">{bk.forEveryone}</option>
        </select>
        <select value={unit} onChange={(e) => setUnit(e.target.value as CostUnit)} aria-label={bk.howOften} className="input w-auto">
          <option value="trip">{bk.wholeTrip}</option>
          <option value="day">{bk.eachDay}</option>
          <option value="night">{bk.eachNight}</option>
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {t.trip.budget.travelers.save}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className="btn btn-ghost btn-sm">
          {bk.cancel}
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
  const { t, locale } = useT();
  const w = t.trip.budget.bar;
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
          ? fmt(w.yourBudget, { amount: formatMoney(target, currency, locale) })
          : fmt(w.against, { total: formatMoneyRange(total, currency, locale), target: formatMoney(target, currency, locale) })}
        {left >= 0
          ? fmt(compact ? w.toSpare : w.toSpareHigh, { amount: formatMoney(left, currency, locale) })
          : compact
            ? fmt(w.upToOver, { amount: formatMoney(-left, currency, locale) })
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
  const { t } = useT();
  const w = t.trip.budget.form;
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
          setError(w.needAmount);
          return;
        }
        save(value);
      }}
    >
      <label htmlFor="trip-budget" className="label">
        {travelers > 1 ? fmt(w.labelAll, { count: travelers }) : w.label}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="trip-budget"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={w.placeholder}
          className="input w-36 tabular-nums"
        />
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          aria-label={t.trip.booking.currency}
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
          {target ? w.update : w.set}
        </button>
        {target && (
          <button type="button" disabled={saving} onClick={() => save(null)} className="btn btn-ghost">
            {w.remove}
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
