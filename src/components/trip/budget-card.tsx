"use client";

import {
  BedDouble,
  CarTaxiFront,
  ChevronDown,
  CreditCard,
  HandCoins,
  Landmark,
  LifeBuoy,
  LoaderCircle,
  type LucideIcon,
  Plane,
  Plus,
  Receipt,
  ShieldCheck,
  Smartphone,
  Stamp,
  Ticket,
  TramFront,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { formatMoney, formatMoneyExact, formatMoneyRange } from "@/lib/money";
import { setTravelers, setTripBudget, updateTripCosts } from "@/lib/trips/actions";
import {
  type BudgetSummary,
  type CostBasis,
  type CostUnit,
  CURRENCIES,
  type ExtraKind,
  type ExtraLine,
  type Money,
} from "@/lib/trips/types";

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
};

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

/**
 * The estimated cost of the whole trip: the stops in the plan plus getting there, the stay,
 * transfers, getting around, meals, the traveler's own items and a buffer. Shown per person, for
 * the group, in the home currency, per day, against an optional budget for the trip.
 */
export function BudgetCard({ tripId, budget, status, extrasStatus, stopsStatus, homeCurrency, profileGaps }: Props) {
  const { currency } = budget;
  const statuses = [status, extrasStatus, stopsStatus];
  const loading = statuses.includes("loading");

  if (!currency) {
    const error = statuses.find((s) => s && s !== "loading");
    return (
      <section className="card flex items-center gap-3.5 px-4 py-3.5 sm:px-5" aria-live="polite">
        <Tile>{loading ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Wallet className="size-5" aria-hidden />}</Tile>
        <p className="min-w-0 flex-1 text-fg-muted">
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
  const inHome = (money: Money) =>
    home ? formatMoneyRange({ min: money.min * home.rate, max: money.max * home.rate }, home.currency) : null;
  const wholeTrip = budget.extras.length > 0;

  return (
    <section className="card overflow-hidden" aria-label="Estimated budget">
      <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
        <Tile>{loading ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Wallet className="size-5" aria-hidden />}</Tile>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-bold tabular-nums">≈ {formatMoneyRange(budget.perPerson, currency)}</span>
            <span className="text-sm text-fg-muted">per person</span>
          </p>
          <p className="mt-0.5 text-xs text-fg-subtle tabular-nums" aria-live="polite">
            {budget.travelers > 1 && `${formatMoneyRange(budget.total, currency)} for ${budget.travelers} · `}
            {home && `≈ ${inHome(budget.perPerson)} per person · `}
            {extrasStatus === "loading"
              ? "estimating getting there, stay, meals and fees…"
              : stopsStatus === "loading"
                ? "estimating missing prices…"
                : wholeTrip
                ? "whole trip"
                : "stops in your plan"}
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

          <Travelers
            key={`${budget.travelers}-${budget.childAges.join(",")}`}
            tripId={tripId}
            travelers={budget.travelers}
            childAges={budget.childAges}
          />

          <Breakdown
            tripId={tripId}
            budget={budget}
            currency={currency}
            extrasLoading={extrasStatus === "loading"}
            profileGaps={profileGaps}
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

          <BudgetForm
            key={`${budget.target?.amount ?? ""}-${budget.target?.currency ?? ""}`}
            tripId={tripId}
            target={budget.target}
            travelers={budget.travelers}
            defaultCurrency={budget.target?.currency ?? homeCurrency}
          />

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

/** Every part of the total, one row each, with the traveler's edits inline. */
function Breakdown({
  tripId,
  budget,
  currency,
  extrasLoading,
  profileGaps,
}: {
  tripId: string;
  budget: BudgetSummary;
  currency: string;
  extrasLoading: boolean;
  profileGaps: ProfileGaps;
}) {
  const [editing, setEditing] = useState<string | null>(null);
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
      <ul className="mt-2 divide-y rounded-lg border">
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
          editing === line.id ? (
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

        <li className="flex items-baseline justify-between gap-3 bg-surface-muted/60 px-3 py-3">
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
  travelers,
  currency,
  disabled,
  onEdit,
  onExclude,
  onReset,
  onRemove,
  profileGaps,
}: {
  line: ExtraLine;
  travelers: number;
  currency: string;
  disabled: boolean;
  profileGaps: ProfileGaps;
  onEdit: () => void;
  onExclude: () => void;
  onReset: () => void;
  onRemove: () => void;
}) {
  const estimated = line.source === "estimate";
  const counted = !line.off && line.basis !== null;
  const tag = line.off ? (
    <span className="badge h-5 text-[0.6875rem]">not counted</span>
  ) : estimated ? (
    line.basis && <span className="badge h-5 text-[0.6875rem]">estimate</span>
  ) : (
    <span className="badge badge-accent h-5 text-[0.6875rem]">yours</span>
  );
  const amount = line.total ? (estimated ? `≈ ${formatMoneyRange(line.total, currency)}` : formatMoneyRange(line.total, currency)) : "—";
  const perDay = estimated && (line.estimate?.days?.length ?? 0) > 1;
  const needsHome = line.kind === "getting_there" && estimated && !line.basis && profileGaps.homeAirport;
  const needsPassport = line.kind === "entry" && estimated && !line.basis && profileGaps.passport;

  return (
    <Row icon={KIND_ICON[line.kind]} label={line.label} amount={amount} muted={!counted} tag={tag}>
      {counted && line.basis && (
        <p className="text-xs text-fg-muted tabular-nums">
          {describeBasis(line.basis, estimated, travelers)}
          {perDay && " on average"}
        </p>
      )}
      {line.note && (estimated || line.off) && <p className="mt-0.5 text-xs text-fg-subtle">{line.note}</p>}
      {line.basis && line.total === null && !line.off && (
        <p className="mt-0.5 text-xs text-warning">Can&apos;t convert {line.basis.currency} right now, so it isn&apos;t added.</p>
      )}

      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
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
      </div>
    </Row>
  );
}

/** Who's going: adults and each child's age, so children get child prices. */
function Travelers({ tripId, travelers, childAges }: { tripId: string; travelers: number; childAges: number[] }) {
  const [editing, setEditing] = useState(false);
  const [adults, setAdults] = useState(Math.max(1, travelers - childAges.length));
  const [ages, setAges] = useState(childAges);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const summary = [
    `${travelers - childAges.length} adult${travelers - childAges.length === 1 ? "" : "s"}`,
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
          const result = await setTravelers(tripId, { adults, childAges: ages });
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
        Trip ≈ {formatMoneyRange(total, currency)} against your {formatMoney(target, currency)}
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
