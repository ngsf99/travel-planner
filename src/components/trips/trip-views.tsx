/* eslint-disable @next/next/no-img-element -- cover photos come from an auth-gated redirect route */

import { ArrowRight, CalendarDays, ChevronRight, MapPin, Users } from "lucide-react";

import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import { Link } from "@/i18n/link";
import { getT } from "@/i18n/server";
import { countdown, countdownText, formatDay, formatDayMonth, formatRange, monthShort, tripLength } from "@/lib/dates";
import { formatMoney, formatMoneyRange } from "@/lib/money";
import type { TripOverview } from "@/lib/trips/queries";

type Props = { upcoming: TripOverview[]; past: TripOverview[]; today: string };

/** The page's strings and language, read once per component (getT is static and cheap). */
type I18n = { t: Dictionary; locale: Locale };

const STATUS_TONE: Partial<Record<TripOverview["status"], string>> = { draft: "", generating: "badge-accent", failed: "badge-danger" };

function status(trip: TripOverview, { t }: I18n) {
  const tone = STATUS_TONE[trip.status];
  if (tone === undefined) return null;
  return { label: t.trips.status[trip.status as keyof typeof t.trips.status], tone };
}

/** "2 adults, 1 child" */
function people(trip: TripOverview, { t, locale }: I18n) {
  const adults = plural(locale, t.trips.adults, trip.travelers - trip.children);
  return trip.children > 0 ? fmt(t.trips.people, { adults, children: plural(locale, t.trips.children, trip.children) }) : adults;
}

/** "5 days · 4 nights" / "4泊5日" */
function stay(days: number, { t, locale }: I18n) {
  return fmt(t.trips.stay, { days: plural(locale, t.trips.days, days), nights: plural(locale, t.trips.nights, days - 1) });
}

function when(trip: TripOverview, today: string, { t, locale }: I18n) {
  return countdownText(countdown(trip.startDate, trip.endDate, today), t, locale);
}

/** The large card's badge: "Next trip · in 110 days", "Happening now · Day 2 of 5". */
function nextBadge(trip: TripOverview, today: string, i18n: I18n) {
  const { t, locale } = i18n;
  const c = countdown(trip.startDate, trip.endDate, today);
  if (c.phase === "during") return fmt(t.trips.happeningNow, { value: countdownText(c, t, locale).value });
  if (c.phase === "before" && c.days === 1) return t.trips.nextTomorrow;
  return plural(locale, t.trips.nextIn, c.phase === "before" ? c.days : 0);
}

function verdict(money: NonNullable<TripOverview["money"]>, { t }: I18n) {
  if (money.target === null) return null;
  if (money.total.max <= money.target) return { label: t.trips.withinBudget, text: "text-success", bar: "bg-success" };
  if (money.total.min <= money.target) return { label: t.trips.mayGoOver, text: "text-warning", bar: "bg-warning" };
  return { label: t.trips.overBudget, text: "text-danger", bar: "bg-danger" };
}

/** Cards: the next trip gets a large card with its dates, budget and bookings; the rest follow. */
export async function TripCards({ upcoming, past, today }: Props) {
  const { t } = await getT();
  const [next, ...later] = upcoming;
  return (
    <div className="space-y-8">
      {next && <NextTrip trip={next} today={today} />}
      {later.length > 0 && (
        <Section title={t.trips.afterThat} count={later.length}>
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
        <Section title={t.trips.past} count={past.length}>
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
export async function TripList({ upcoming, past, today }: Props) {
  const { t } = await getT();
  return (
    <div className="space-y-8">
      {upcoming.length > 0 && (
        <Section title={t.trips.upcoming} count={upcoming.length}>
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
        <Section title={t.trips.past} count={past.length}>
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

function CalTile({ date, locale, muted = false }: { date: string; locale: Locale; muted?: boolean }) {
  return (
    <div
      className={`w-13 shrink-0 overflow-hidden rounded-lg text-center ${muted ? "bg-surface-muted" : "bg-surface shadow-xs"}`}
      aria-hidden
    >
      <div className="bg-fg text-[0.625rem] leading-[1.125rem] font-bold tracking-wider text-surface uppercase">{monthShort(date, locale)}</div>
      <div className="pt-px pb-0.5 text-xl leading-7 font-bold tabular-nums">{Number(date.slice(8))}</div>
    </div>
  );
}

/** The estimate against the budget as a thin bar: sure part, unsure part, and a mark at the budget. */
function MoneyBar({ money, i18n }: { money: NonNullable<TripOverview["money"]>; i18n: I18n }) {
  const state = verdict(money, i18n);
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

function Bookings({ toBook, t }: { toBook: NonNullable<TripOverview["toBook"]>; t: Dictionary }) {
  if (toBook.open === 0) {
    return toBook.booked > 0 ? (
      <span className="badge badge-success">{t.trips.allBooked}</span>
    ) : (
      <span className="text-xs text-fg-subtle">{t.trips.nothingToBook}</span>
    );
  }
  return toBook.late > 0 ? (
    <span className="badge badge-danger">{fmt(t.trips.late, { count: toBook.late })}</span>
  ) : (
    <span className="badge badge-warning">{fmt(t.trips.toBook, { count: toBook.open })}</span>
  );
}

/** "● 2 to book · first by 14 Mar", as one line of text on the large card. */
function NextBookings({ toBook, i18n: { t, locale } }: { toBook: NonNullable<TripOverview["toBook"]>; i18n: I18n }) {
  const dot = toBook.open === 0 ? "bg-success" : toBook.late > 0 ? "bg-danger" : "bg-warning";
  return (
    <p className="flex flex-1 items-center gap-2 pb-0.5 text-sm whitespace-nowrap">
      <span className={`size-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      {toBook.open === 0 ? (
        <span className="font-semibold">{toBook.booked > 0 ? t.trips.allBooked : t.trips.nothingToBook}</span>
      ) : (
        <span>
          <span className="font-semibold">{fmt(t.trips.toBook, { count: toBook.open })}</span>
          <span className="text-fg-muted">
            {toBook.late > 0
              ? ` · ${fmt(t.trips.late, { count: toBook.late })}`
              : toBook.nextBy
                ? ` · ${fmt(t.trips.firstBy, { date: formatDayMonth(toBook.nextBy, locale) })}`
                : ""}
          </span>
        </span>
      )}
    </p>
  );
}

async function NextTrip({ trip, today }: { trip: TripOverview; today: string }) {
  const i18n = await getT();
  const { t, locale } = i18n;
  const days = tripLength(trip.startDate, trip.endDate);
  const badge = status(trip, i18n);
  const { money, toBook } = trip;
  const state = money && verdict(money, i18n);
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="card group grid overflow-hidden transition-shadow hover:shadow-md md:grid-cols-[minmax(0,38%)_minmax(0,1fr)]"
    >
      <Cover trip={trip} width={960} className="aspect-[16/9] md:aspect-auto md:min-h-64" />
      <div className="flex min-w-0 flex-col gap-3 p-5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="badge badge-accent">{nextBadge(trip, today, i18n)}</span>
          {badge && <span className={`badge ${badge.tone}`}>{badge.label}</span>}
          <span className="text-sm text-fg-subtle">{trip.destination}</span>
        </p>
        <div className="min-w-0">
          <h2 className="text-2xl leading-8 font-bold tracking-tight group-hover:text-accent-strong">{trip.title}</h2>
          {trip.summary && <p className="mt-0.5 truncate text-sm text-fg-muted">{trip.summary}</p>}
        </div>
        <dl className="panel-muted grid grid-cols-2 gap-x-5 gap-y-3 px-4 py-3 sm:flex">
          <Fact label={fmt(t.trips.datesYear, { year: trip.startDate.slice(0, 4) })} wide>
            {/* Each date stays whole; a narrow card breaks at the arrow. */}
            <span className="whitespace-nowrap">{formatDay(trip.startDate, locale)}</span> →{" "}
            <span className="whitespace-nowrap">{formatDay(trip.endDate, locale)}</span>
          </Fact>
          <Fact label={t.trips.length}>{stay(days, i18n)}</Fact>
          <Fact label={t.trips.travelers}>{people(trip, i18n)}</Fact>
        </dl>
        <div className="mt-auto flex flex-wrap items-end gap-x-5 gap-y-3 pt-1">
          {money && (
            <div className="min-w-56 flex-[1.4]">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm tabular-nums">
                <span>
                  <span className="font-bold">≈ {formatMoneyRange(money.total, money.currency, locale)}</span>
                  <span className="whitespace-nowrap text-fg-muted">
                    {money.target !== null
                      ? fmt(t.trips.ofBudget, { amount: formatMoney(money.target, money.currency, locale) })
                      : fmt(t.trips.forTravelers, { count: trip.travelers })}
                  </span>
                </span>
                {state ? (
                  <span className={`font-semibold ${state.text}`}>{state.label}</span>
                ) : (
                  <span className="text-fg-subtle">{t.trips.noBudget}</span>
                )}
              </p>
              <div className="mt-1.5">
                {state ? <MoneyBar money={money} i18n={i18n} /> : <div className="h-1.5 rounded-full bg-surface-muted" aria-hidden />}
              </div>
            </div>
          )}
          {toBook && <NextBookings toBook={toBook} i18n={i18n} />}
          <span className="btn btn-dark ml-auto">
            {trip.status === "ready" ? t.trips.openTrip : t.trips.finishPlanning} <ArrowRight className="size-4" aria-hidden />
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

async function TripCard({ trip, today }: { trip: TripOverview; today: string }) {
  const i18n = await getT();
  const { t, locale } = i18n;
  const days = tripLength(trip.startDate, trip.endDate);
  const badge = status(trip, i18n);
  return (
    <Link href={`/trips/${trip.id}`} className="card group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <div className="relative">
        <Cover trip={trip} width={640} className="aspect-[16/9]" />
        {badge && <span className={`badge absolute top-3 left-3 shadow-xs ${badge.tone}`}>{badge.label}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs text-fg-subtle">{trip.destination}</p>
        <h3 className="mt-0.5 text-md leading-snug group-hover:text-accent-strong">{trip.title}</h3>
        <p className="mt-0.5 text-xs text-fg-subtle tabular-nums">{when(trip, today, i18n).phrase}</p>
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-sm text-fg-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" aria-hidden />
            {formatRange(trip.startDate, trip.endDate, locale)}
          </span>
          <span className="tabular-nums">{fmt(t.trips.daysShort, { count: days })}</span>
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

async function ListHead() {
  const { t } = await getT();
  const h = t.trips.head;
  return (
    <div className="mb-1.5 hidden items-center gap-4 pr-4 pl-3 text-xs text-fg-subtle md:flex" aria-hidden>
      <span className="w-13 shrink-0">{h.starts}</span>
      <span className="min-w-0 flex-[1.3]">{h.trip}</span>
      <span className={COL.dates}>{h.dates}</span>
      <span className={COL.budget}>{h.budget}</span>
      <span className={COL.bookings}>{h.bookings}</span>
      <span className={COL.when}>{h.countdown}</span>
      <span className="size-4 shrink-0" />
    </div>
  );
}

async function TripRow({ trip, today }: { trip: TripOverview; today: string }) {
  const i18n = await getT();
  const { t, locale } = i18n;
  const days = tripLength(trip.startDate, trip.endDate);
  const time = when(trip, today, i18n);
  const badge = status(trip, i18n);
  const { money, toBook } = trip;
  const state = money && verdict(money, i18n);
  const estimate = money && `≈ ${formatMoneyRange(money.total, money.currency, locale)}`;
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="card group flex items-center gap-3 rounded-xl py-3 pr-3 pl-3 transition-shadow hover:shadow-md md:gap-4 md:pr-4"
    >
      <CalTile date={trip.startDate} locale={locale} muted />
      <div className="min-w-0 flex-[1.3]">
        <p className="truncate text-xs text-fg-subtle">{trip.destination}</p>
        <h3 className="line-clamp-2 text-base leading-snug font-semibold group-hover:text-accent-strong md:line-clamp-1">{trip.title}</h3>
        <p className="truncate text-xs text-fg-muted tabular-nums md:hidden">
          {formatRange(trip.startDate, trip.endDate, locale)} · {fmt(t.trips.daysShort, { count: days })}
        </p>
      </div>
      <div className={COL.dates}>
        <p className="truncate text-sm font-semibold tabular-nums">
          {fmt(t.trips.dateSpanYear, {
            start: formatDay(trip.startDate, locale),
            end: formatDay(trip.endDate, locale),
            year: trip.endDate.slice(0, 4),
          })}
        </p>
        <p className="truncate text-xs text-fg-subtle">
          {plural(locale, t.trips.days, days)} · {people(trip, i18n)}
        </p>
      </div>
      <div
        className={COL.budget}
        title={
          money
            ? `${estimate}${money.target !== null ? fmt(t.trips.ofBudget, { amount: formatMoney(money.target, money.currency, locale) }) : ""}`
            : undefined
        }
      >
        {money && state ? (
          <>
            <p className={`mb-1 text-xs font-semibold ${state.text}`}>{state.label}</p>
            <MoneyBar money={money} i18n={i18n} />
          </>
        ) : money ? (
          <p className="text-xs text-fg-muted tabular-nums">{estimate}</p>
        ) : null}
      </div>
      <div className={COL.bookings}>
        {badge ? <span className={`badge ${badge.tone}`}>{badge.label}</span> : toBook ? <Bookings toBook={toBook} t={t} /> : null}
      </div>
      <div className={COL.when}>
        <p className="text-xs text-fg-subtle">{time.label}</p>
        <p className="text-sm font-semibold whitespace-nowrap tabular-nums">{time.value}</p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
    </Link>
  );
}
