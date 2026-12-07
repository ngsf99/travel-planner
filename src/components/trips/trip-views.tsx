/* eslint-disable @next/next/no-img-element -- cover photos come from an auth-gated redirect route */

import { ArrowRight, CalendarDays, ChevronRight, MapPin, Users } from "lucide-react";
import Link from "next/link";

import { countdown, formatDay, formatRange, tripLength } from "@/lib/dates";
import { formatMoney, formatMoneyRange } from "@/lib/money";
import type { TripOverview } from "@/lib/trips/queries";

type Props = { upcoming: TripOverview[]; past: TripOverview[]; today: string };

const STATUS: Partial<Record<TripOverview["status"], { label: string; tone: string }>> = {
  draft: { label: "Not planned", tone: "" },
  generating: { label: "Planning…", tone: "badge-accent" },
  failed: { label: "Failed", tone: "badge-danger" },
};

const MONTH = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3);
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function people(trip: TripOverview) {
  const adults = trip.travelers - trip.children;
  return `${adults} adult${adults === 1 ? "" : "s"}${trip.children > 0 ? `, ${trip.children} child${trip.children === 1 ? "" : "ren"}` : ""}`;
}

/** "In 110 days", "Tomorrow", "Day 2 of 5", "3 days ago". */
function when(trip: TripOverview, today: string) {
  const { label, value } = countdown(trip.startDate, trip.endDate, today);
  return { label, value, phrase: label === "Starts in" ? `In ${value}` : label === "Ended" ? `Ended ${value.toLowerCase()}` : value };
}

function verdict(money: NonNullable<TripOverview["money"]>) {
  if (money.target === null) return null;
  if (money.total.max <= money.target) return { label: "Within budget", text: "text-success", bar: "bg-success" };
  if (money.total.min <= money.target) return { label: "May go over", text: "text-warning", bar: "bg-warning" };
  return { label: "Over budget", text: "text-danger", bar: "bg-danger" };
}

/** Cards: the next trip gets a large card with its dates, budget and bookings; the rest follow. */
export function TripCards({ upcoming, past, today }: Props) {
  const [next, ...later] = upcoming;
  return (
    <div className="space-y-8">
      {next && <NextTrip trip={next} today={today} />}
      {later.length > 0 && (
        <Section title="After that" count={later.length}>
          <ul className="grid-cards">
            {later.map((trip) => (
              <li key={trip.id}>
                <TripCard trip={trip} today={today} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {past.length > 0 && (
        <Section title="Past" count={past.length}>
          <ul className="grid-cards">
            {past.map((trip) => (
              <li key={trip.id}>
                <TripCard trip={trip} today={today} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** List: one row per trip, led by its start date, with budget, bookings and a countdown. */
export function TripList({ upcoming, past, today }: Props) {
  return (
    <div className="space-y-8">
      {upcoming.length > 0 && (
        <Section title="Upcoming" count={upcoming.length}>
          <ListHead />
          <ul className="space-y-2">
            {upcoming.map((trip) => (
              <li key={trip.id}>
                <TripRow trip={trip} today={today} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {past.length > 0 && (
        <Section title="Past" count={past.length}>
          <ul className="space-y-2">
            {past.map((trip) => (
              <li key={trip.id}>
                <TripRow trip={trip} today={today} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="section-title">{title}</h2>
        <span className="text-sm text-fg-subtle tabular-nums">{count}</span>
      </div>
      {children}
    </section>
  );
}

function Cover({ trip, width, className }: { trip: TripOverview; width: number; className: string }) {
  return (
    <div className={`relative overflow-hidden bg-surface-muted ${className}`}>
      {trip.coverPhoto ? (
        <img
          src={`/api/places/photo?name=${encodeURIComponent(trip.coverPhoto)}&w=${width}`}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-fg-subtle">
          <MapPin className="size-6" aria-hidden />
        </div>
      )}
    </div>
  );
}

function CalTile({ date, muted = false }: { date: string; muted?: boolean }) {
  return (
    <div
      className={`w-13 shrink-0 overflow-hidden rounded-lg text-center ${muted ? "bg-surface-muted" : "bg-surface shadow-xs"}`}
      aria-hidden
    >
      <div className="bg-fg text-[0.625rem] leading-[1.125rem] font-bold tracking-wider text-surface uppercase">{MONTH(date)}</div>
      <div className="pt-px pb-0.5 text-xl leading-7 font-bold tabular-nums">{Number(date.slice(8))}</div>
    </div>
  );
}

/** The estimate against the budget as a thin bar: sure part, unsure part, and a mark at the budget. */
function MoneyBar({ money }: { money: NonNullable<TripOverview["money"]> }) {
  const state = verdict(money);
  if (!state || money.target === null) return null;
  const scale = Math.max(money.target, money.total.max) * 1.08 || 1;
  const pct = (value: number) => `${Math.min(100, (value / scale) * 100)}%`;
  return (
    <div className="relative h-1.5 rounded-full bg-surface-muted" aria-hidden>
      <div className="absolute inset-y-0 left-0 rounded-full grad-fresh" style={{ width: pct(money.total.min) }} />
      <div
        className={`absolute inset-y-0 rounded-full ${state.bar}`}
        style={{ left: pct(money.total.min), width: `calc(${pct(money.total.max)} - ${pct(money.total.min)})` }}
      />
      <div className="absolute -inset-y-0.5 w-0.5 rounded-full bg-fg" style={{ left: pct(money.target) }} />
    </div>
  );
}

function Bookings({ toBook }: { toBook: NonNullable<TripOverview["toBook"]> }) {
  if (toBook.open === 0) {
    return toBook.booked > 0 ? <span className="badge badge-success">All booked</span> : <span className="text-xs text-fg-subtle">Nothing to book</span>;
  }
  return toBook.late > 0 ? (
    <span className="badge badge-danger">{toBook.late} late</span>
  ) : (
    <span className="badge badge-warning">{toBook.open} to book</span>
  );
}

/** "● 2 to book · first by 14 Mar", as one line of text on the large card. */
function NextBookings({ toBook }: { toBook: NonNullable<TripOverview["toBook"]> }) {
  const dot = toBook.open === 0 ? "bg-success" : toBook.late > 0 ? "bg-danger" : "bg-warning";
  return (
    <p className="flex flex-1 items-center gap-2 pb-0.5 text-sm whitespace-nowrap">
      <span className={`size-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      {toBook.open === 0 ? (
        <span className="font-semibold">{toBook.booked > 0 ? "All booked" : "Nothing to book"}</span>
      ) : (
        <span>
          <span className="font-semibold">{toBook.open} to book</span>
          <span className="text-fg-muted">
            {toBook.late > 0 ? ` · ${toBook.late} late` : toBook.nextBy ? ` · first by ${shortDate(toBook.nextBy)}` : ""}
          </span>
        </span>
      )}
    </p>
  );
}

function NextTrip({ trip, today }: { trip: TripOverview; today: string }) {
  const days = tripLength(trip.startDate, trip.endDate);
  const time = when(trip, today);
  const status = STATUS[trip.status];
  const { money, toBook } = trip;
  const state = money && verdict(money);
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="card group grid overflow-hidden transition-shadow hover:shadow-md md:grid-cols-[minmax(0,38%)_minmax(0,1fr)]"
    >
      <Cover trip={trip} width={960} className="aspect-[16/9] md:aspect-auto md:min-h-64" />
      <div className="flex min-w-0 flex-col gap-3 p-5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="badge badge-accent">
            {time.label === "Happening now" ? `Happening now · ${time.value}` : `Next trip · ${time.phrase.toLowerCase()}`}
          </span>
          {status && <span className={`badge ${status.tone}`}>{status.label}</span>}
          <span className="text-sm text-fg-subtle">{trip.destination}</span>
        </p>
        <div className="min-w-0">
          <h2 className="text-2xl leading-8 font-bold tracking-tight group-hover:text-accent-strong">{trip.title}</h2>
          {trip.summary && <p className="mt-0.5 truncate text-sm text-fg-muted">{trip.summary}</p>}
        </div>
        <dl className="panel-muted grid grid-cols-2 gap-x-5 gap-y-3 px-4 py-3 sm:flex">
          <Fact label={`Dates · ${trip.startDate.slice(0, 4)}`} wide>
            {formatDay(trip.startDate)} → {formatDay(trip.endDate)}
          </Fact>
          <Fact label="Length">
            {days} day{days === 1 ? "" : "s"} · {days - 1} night{days === 2 ? "" : "s"}
          </Fact>
          <Fact label="Travelers">{people(trip)}</Fact>
        </dl>
        <div className="mt-auto flex flex-wrap items-end gap-x-5 gap-y-3 pt-1">
          {money && (
            <div className="min-w-56 flex-[1.4]">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm tabular-nums">
                <span>
                  <span className="font-bold">≈ {formatMoneyRange(money.total, money.currency)}</span>
                  <span className="text-fg-muted">
                    {money.target !== null ? ` of ${formatMoney(money.target, money.currency)}` : ` for ${trip.travelers}`}
                  </span>
                </span>
                {state ? (
                  <span className={`font-semibold ${state.text}`}>{state.label}</span>
                ) : (
                  <span className="text-fg-subtle">No budget set</span>
                )}
              </p>
              <div className="mt-1.5">
                {state ? <MoneyBar money={money} /> : <div className="h-1.5 rounded-full bg-surface-muted" aria-hidden />}
              </div>
            </div>
          )}
          {toBook && <NextBookings toBook={toBook} />}
          <span className="btn btn-dark ml-auto">
            {trip.status === "ready" ? "Open trip" : "Finish planning"} <ArrowRight className="size-4" aria-hidden />
          </span>
        </div>
      </div>
    </Link>
  );
}

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "max-sm:col-span-2 sm:flex-[1.7]" : "sm:flex-1"}`}>
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function TripCard({ trip, today }: { trip: TripOverview; today: string }) {
  const days = tripLength(trip.startDate, trip.endDate);
  const status = STATUS[trip.status];
  return (
    <Link href={`/trips/${trip.id}`} className="card group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <div className="relative">
        <Cover trip={trip} width={640} className="aspect-[16/9]" />
        {status && <span className={`badge absolute top-3 left-3 shadow-xs ${status.tone}`}>{status.label}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs text-fg-subtle">{trip.destination}</p>
        <h3 className="mt-0.5 text-md leading-snug group-hover:text-accent-strong">{trip.title}</h3>
        <p className="mt-0.5 text-xs text-fg-subtle tabular-nums">{when(trip, today).phrase}</p>
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-sm text-fg-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" aria-hidden />
            {formatRange(trip.startDate, trip.endDate)}
          </span>
          <span className="tabular-nums">{days}d</span>
          <span className="flex items-center gap-1">
            <Users className="size-3.5" aria-hidden />
            {trip.travelers}
          </span>
        </p>
      </div>
    </Link>
  );
}

/** Column widths shared by the list's heading and its rows. */
const COL = {
  dates: "hidden min-w-0 flex-1 md:block",
  budget: "hidden w-36 shrink-0 xl:block",
  bookings: "hidden w-24 shrink-0 sm:block",
  when: "w-20 shrink-0 text-right",
};

function ListHead() {
  return (
    <div className="mb-1.5 hidden items-center gap-4 pr-4 pl-3 text-xs text-fg-subtle md:flex" aria-hidden>
      <span className="w-13 shrink-0">Starts</span>
      <span className="min-w-0 flex-[1.3]">Trip</span>
      <span className={COL.dates}>Dates</span>
      <span className={COL.budget}>Budget</span>
      <span className={COL.bookings}>Bookings</span>
      <span className={COL.when}>Countdown</span>
      <span className="size-4 shrink-0" />
    </div>
  );
}

function TripRow({ trip, today }: { trip: TripOverview; today: string }) {
  const days = tripLength(trip.startDate, trip.endDate);
  const time = when(trip, today);
  const status = STATUS[trip.status];
  const { money, toBook } = trip;
  const state = money && verdict(money);
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="card group flex items-center gap-3 rounded-xl py-3 pr-3 pl-3 transition-shadow hover:shadow-md md:gap-4 md:pr-4"
    >
      <CalTile date={trip.startDate} muted />
      <div className="min-w-0 flex-[1.3]">
        <p className="truncate text-xs text-fg-subtle">{trip.destination}</p>
        <h3 className="line-clamp-2 text-base leading-snug font-semibold group-hover:text-accent-strong md:line-clamp-1">{trip.title}</h3>
        <p className="truncate text-xs text-fg-muted tabular-nums md:hidden">
          {formatRange(trip.startDate, trip.endDate)} · {days}d
        </p>
      </div>
      <div className={COL.dates}>
        <p className="truncate text-sm font-semibold tabular-nums">
          {formatDay(trip.startDate)} → {formatDay(trip.endDate)} {trip.endDate.slice(0, 4)}
        </p>
        <p className="truncate text-xs text-fg-subtle">
          {days} day{days === 1 ? "" : "s"} · {people(trip)}
        </p>
      </div>
      <div
        className={COL.budget}
        title={
          money
            ? `≈ ${formatMoneyRange(money.total, money.currency)}${money.target !== null ? ` of ${formatMoney(money.target, money.currency)}` : ""}`
            : undefined
        }
      >
        {money && state ? (
          <>
            <p className={`mb-1 text-xs font-semibold ${state.text}`}>{state.label}</p>
            <MoneyBar money={money} />
          </>
        ) : money ? (
          <p className="text-xs text-fg-muted tabular-nums">≈ {formatMoneyRange(money.total, money.currency)}</p>
        ) : null}
      </div>
      <div className={COL.bookings}>
        {status ? <span className={`badge ${status.tone}`}>{status.label}</span> : toBook ? <Bookings toBook={toBook} /> : null}
      </div>
      <div className={COL.when}>
        <p className="text-xs text-fg-subtle">{time.label}</p>
        <p className="text-sm font-semibold whitespace-nowrap tabular-nums">{time.value}</p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
    </Link>
  );
}
