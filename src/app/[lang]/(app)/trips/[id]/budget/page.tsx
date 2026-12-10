import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { paymentStatus } from "@/components/trip/booking-form";
import { requireUser } from "@/lib/auth/session";
import { formatRange } from "@/lib/dates";
import { formatMoney, formatMoneyExact, formatMoneyRange } from "@/lib/money";
import { getTripWorkspace } from "@/lib/trips/queries";

import { PrintButton } from "./print-button";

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
  const data = await getTripWorkspace(id, user.id);
  if (!data) notFound();
  const { trip, budget, spending, snapshot } = data;
  const currency = budget.currency;
  const name = (personId: string) => spending?.people.find((p) => p.id === personId)?.name ?? personId;
  const stopTitle = new Map(snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.title])));
  const due = budget.payments.items.filter((i) => i.status !== "paid");

  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/trips/${trip.id}`} className="link-muted flex items-center gap-1 text-sm">
          <ChevronLeft className="size-4" aria-hidden /> Back to the trip
        </Link>
        <div className="flex gap-2">
          <a href={`/api/trips/${trip.id}/budget.csv`} className="btn btn-secondary">
            Download spreadsheet
          </a>
          <PrintButton />
        </div>
      </div>

      <header>
        <p className="text-sm text-fg-subtle">{trip.destination}</p>
        <h1 className="page-title">{trip.title}: budget</h1>
        <p className="text-fg-muted">
          {formatRange(trip.startDate, trip.endDate)} · {budget.travelers} traveler{budget.travelers === 1 ? "" : "s"}
        </p>
      </header>

      {!currency ? (
        <p className="text-fg-muted">No prices in this plan yet.</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label="Estimated total" value={`≈ ${formatMoneyRange(budget.total, currency)}`} />
            <Tile label="Per person" value={`≈ ${formatMoneyRange(budget.perPerson, currency)}`} />
            <Tile
              label="Your budget"
              value={budget.target ? formatMoneyExact(budget.target.amount, budget.target.currency) : "Not set"}
            />
            <Tile label="Spent so far" value={spending ? formatMoneyExact(Math.round(spending.spent), currency) : "—"} />
          </section>

          <Section title="What's in it (whole group)">
            <Row label="Stops in your plan" value={formatMoneyRange(budget.stops, currency)} />
            {budget.extras.map((line) => (
              <Row
                key={line.id}
                label={`${line.label}${line.source === "booked" ? " (booked)" : line.source === "you" ? " (your amount)" : ""}`}
                value={line.total ? formatMoneyRange(line.total, currency) : "not counted"}
              />
            ))}
            {budget.cardFee && budget.cardFee.percent > 0 && (
              <Row label={`Card fees (${budget.cardFee.percent}%)`} value={formatMoneyRange(budget.cardFee.total, currency)} />
            )}
            {budget.buffer.percent > 0 && (
              <Row label={`Buffer (${budget.buffer.percent}%)`} value={formatMoneyRange(budget.buffer.total, currency)} />
            )}
            <Row label="Total" value={`≈ ${formatMoneyRange(budget.total, currency)}`} strong />
          </Section>

          <Section title="Per person, by day">
            {budget.byDay.map((day) => (
              <Row key={day.dayNumber} label={`Day ${day.dayNumber}`} value={formatMoneyRange(day.perPerson, currency)} />
            ))}
          </Section>

          {due.length > 0 && (
            <Section title="Still to pay on bookings">
              {due.map((item) => (
                <Row
                  key={item.itemKey}
                  label={item.kind === "stop" ? (stopTitle.get(item.itemKey.slice(5)) ?? item.label) : item.label}
                  value={paymentStatus(item)}
                />
              ))}
            </Section>
          )}

          {budget.cash.total.max > 0 && (
            <Section title="Cash to bring">
              <Row label="Whole trip" value={`≈ ${formatMoneyRange(budget.cash.total, currency)}`} strong />
              {budget.cash.tip && <p className="py-1 text-sm text-fg-muted">{budget.cash.tip}</p>}
            </Section>
          )}

          {spending && spending.transfers.length > 0 && (
            <Section title="Settle up">
              {spending.transfers.map((t) => (
                <Row key={`${t.from}-${t.to}`} label={`${name(t.from)} pays ${name(t.to)}`} value={formatMoney(t.amount, currency)} />
              ))}
            </Section>
          )}

          <p className="text-xs text-fg-subtle">
            Estimates are typical prices, not quotes.
            {budget.ratesDate && ` Exchange rates from the European Central Bank, ${budget.ratesDate}.`}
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
