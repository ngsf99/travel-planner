import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Suspense } from "react";

import { fmt, plural } from "@/i18n/format";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth/session";
import { paymentStatus } from "@/lib/budget/payment-text";
import { formatRange } from "@/lib/dates";
import { formatMoney, formatMoneyExact, formatMoneyRange } from "@/lib/money";
import { getTripWorkspace } from "@/lib/trips/queries";

import { PrintButton } from "./print-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.trip.budget.report.title };
}

/** A one-page budget summary, laid out for printing or saving as PDF. */
export default function BudgetSummaryPage({ params }: PageProps<"/[lang]/trips/[id]/budget">) {
  return (
    <div className="container-narrow py-2">
      <Suspense fallback={<div className="skeleton h-96 w-full" />}>
        <Summary params={params} />
      </Suspense>
    </div>
  );
}

async function Summary({ params }: { params: PageProps<"/[lang]/trips/[id]/budget">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/trips/${id}/budget`);
  const { t, locale } = await getT();
  const data = await getTripWorkspace(id, user.id, { t, locale });
  if (!data) notFound();
  const { trip, budget, spending, snapshot } = data;
  const currency = budget.currency;
  const name = (personId: string) => spending?.people.find((p) => p.id === personId)?.name ?? personId;
  const stopTitle = new Map(snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.title])));
  const due = budget.payments.items.filter((i) => i.status !== "paid");
  const w = t.trip.budget.report;
  const range = (m: Parameters<typeof formatMoneyRange>[0]) => formatMoneyRange(m, currency ?? "", locale);

  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/trips/${trip.id}`} className="link-muted flex items-center gap-1 text-sm">
          <ChevronLeft className="size-4" aria-hidden /> {w.back}
        </Link>
        <div className="flex gap-2">
          <a href={`/api/trips/${trip.id}/budget.csv`} className="btn btn-secondary">
            {t.trip.budget.download}
          </a>
          <PrintButton />
        </div>
      </div>

      <header>
        <p className="text-sm text-fg-subtle">{trip.destination}</p>
        <h1 className="page-title">{fmt(w.heading, { title: trip.title })}</h1>
        <p className="text-fg-muted">
          {formatRange(trip.startDate, trip.endDate, locale)} · {plural(locale, w.travelers, budget.travelers)}
        </p>
      </header>

      {!currency ? (
        <p className="text-fg-muted">{w.noPrices}</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label={w.estimatedTotal} value={`≈ ${range(budget.total)}`} />
            <Tile label={w.perPerson} value={`≈ ${range(budget.perPerson)}`} />
            <Tile
              label={w.yourBudget}
              value={budget.target ? formatMoneyExact(budget.target.amount, budget.target.currency, locale) : w.notSet}
            />
            <Tile
              label={w.spentSoFar}
              value={spending ? formatMoneyExact(Math.round(spending.spent), currency, locale) : "—"}
            />
          </section>

          <Section title={w.whatsInIt}>
            <Row label={t.trip.budget.stopsInPlan} value={range(budget.stops)} />
            {budget.extras.map((line) => (
              <Row
                key={line.id}
                label={`${line.label}${line.source === "booked" ? w.bookedSuffix : line.source === "you" ? w.yoursSuffix : ""}`}
                value={line.total ? range(line.total) : w.notCounted}
              />
            ))}
            {budget.cardFee && budget.cardFee.percent > 0 && (
              <Row label={fmt(w.cardFees, { percent: budget.cardFee.percent })} value={range(budget.cardFee.total)} />
            )}
            {budget.buffer.percent > 0 && (
              <Row label={fmt(w.buffer, { percent: budget.buffer.percent })} value={range(budget.buffer.total)} />
            )}
            <Row label={t.trip.budget.breakdown.total} value={`≈ ${range(budget.total)}`} strong />
          </Section>

          <Section title={t.trip.budget.perPersonByDay}>
            {budget.byDay.map((day) => (
              <Row key={day.dayNumber} label={fmt(t.trip.budget.day, { day: day.dayNumber })} value={range(day.perPerson)} />
            ))}
          </Section>

          {due.length > 0 && (
            <Section title={w.stillToPay}>
              {due.map((item) => (
                <Row
                  key={item.itemKey}
                  label={item.kind === "stop" ? (stopTitle.get(item.itemKey.slice(5)) ?? item.label) : item.label}
                  value={paymentStatus(item, t, locale)}
                />
              ))}
            </Section>
          )}

          {budget.cash.total.max > 0 && (
            <Section title={w.cashToBring}>
              <Row label={w.wholeTrip} value={`≈ ${range(budget.cash.total)}`} strong />
              {budget.cash.tip && <p className="py-1 text-sm text-fg-muted">{budget.cash.tip}</p>}
            </Section>
          )}

          {spending && spending.transfers.length > 0 && (
            <Section title={w.settleUp}>
              {spending.transfers.map((transfer) => (
                <Row
                  key={`${transfer.from}-${transfer.to}`}
                  label={fmt(w.pays, { from: name(transfer.from), to: name(transfer.to) })}
                  value={formatMoney(transfer.amount, currency, locale)}
                />
              ))}
            </Section>
          )}

          <p className="text-xs text-fg-subtle">
            {w.disclaimer}
            {budget.ratesDate && fmt(t.trip.budget.rates, { date: budget.ratesDate })}
          </p>
        </>
      )}
    </article>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel-muted px-3 py-2">
      <p className="stat-label">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="section-title text-md">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 tabular-nums ${strong ? "font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
