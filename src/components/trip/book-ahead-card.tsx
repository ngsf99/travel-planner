"use client";

import { CalendarCheck, ChevronDown, ExternalLink, LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { setBookAheadDismissed } from "@/lib/trips/actions";
import type { BookAheadRow, PaymentItem, Person } from "@/lib/trips/types";

import { BookingForm, shortDate } from "./booking-form";

type Props = {
  tripId: string;
  rows: BookAheadRow[];
  /** "loading" while the advice is being worked out, an error message, or null. */
  status: string | null;
  /** Bookings by key, to edit one from here. */
  bookings: Record<string, PaymentItem>;
  context: { currency: string; travelers: number; nights: number; days: number; people: Person[] };
};

const NEED = {
  must: { label: "Must book", tone: "badge-danger" },
  recommended: { label: "Recommended", tone: "badge-warning" },
} as const;

/** "Book now: the usual window has passed", "Book by 12 Mar · opens 9 Mar 10:00 JST", "Booked ✓". */
function when(row: BookAheadRow): { text: string; tone: string } {
  if (row.status === "booked") return { text: "Booked ✓", tone: "text-success" };
  const opens = row.opensOn ? ` · bookings open ${shortDate(row.opensOn)}${row.opensAt ? ` ${row.opensAt}` : ""}` : "";
  if (row.status === "late") return { text: `Book now: the usual window (by ${shortDate(row.bookBy)}) has passed`, tone: "text-danger" };
  return { text: `Book by ${shortDate(row.bookBy)}${opens}`, tone: row.status === "soon" ? "text-warning" : "text-fg-muted" };
}

/**
 * What to book before the trip so it doesn't sell out: restaurants, timed tickets, tours and the
 * stay, with a book-by date from the day it's for, how to book, and links to search for it.
 */
export function BookAheadCard({ tripId, rows, status, bookings, context }: Props) {
  const todo = rows.filter((r) => !r.dismissed && r.status !== "booked");
  const done = rows.filter((r) => r.dismissed || r.status === "booked");
  const late = todo.filter((r) => r.status === "late").length;
  const next = todo[0];

  return (
    <section id="book-ahead" className="card overflow-hidden" aria-label="Book ahead">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-fg/4 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
            {status === "loading" && rows.length === 0 ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden />
            ) : (
              <CalendarCheck className="size-5" aria-hidden />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-semibold">Book ahead</span>
            <span className="block text-sm text-fg-muted">
              {status === "loading" && rows.length === 0
                ? "Checking what needs booking…"
                : todo.length === 0
                  ? rows.length
                    ? "Everything that needs booking is booked."
                    : "Nothing in this plan needs booking ahead."
                  : `${todo.length} to book · next: ${next.title} by ${shortDate(next.bookBy)}`}
            </span>
          </span>
          {late > 0 && <span className="badge badge-danger shrink-0">{late} late</span>}
          <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" aria-hidden />
        </summary>

        <div className="px-4 pb-4 sm:px-5">
          {todo.length > 0 && (
            <ul className="list-panels">
              {todo.map((row) => (
                <Row key={row.key} tripId={tripId} row={row} booking={bookings[row.key]} context={context} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <details className="mt-3">
              <summary className="link-muted cursor-pointer text-sm">Booked or skipped ({done.length})</summary>
              <ul className="list-panels mt-2">
                {done.map((row) => (
                  <Row key={row.key} tripId={tripId} row={row} booking={bookings[row.key]} context={context} />
                ))}
              </ul>
            </details>
          )}
          <p className="hint mt-3">
            Typical booking times from Claude, not live availability. Check the venue&apos;s own site for exact dates.
            {status === "loading" && rows.length > 0 && " Updating for your latest changes…"}
          </p>
          {status && status !== "loading" && <p className="mt-1 text-xs text-warning">{status}</p>}
        </div>
      </details>
    </section>
  );
}

function Row({
  tripId,
  row,
  booking,
  context,
}: {
  tripId: string;
  row: BookAheadRow;
  booking: PaymentItem | undefined;
  context: Props["context"];
}) {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const need = NEED[row.need];
  const due = when(row);

  function dismiss(dismissed: boolean) {
    setError(null);
    startSaving(async () => {
      const result = await setBookAheadDismissed(tripId, { key: row.key, dismissed });
      if (result.error) setError(result.error);
    });
  }

  return (
    <li className={`px-3.5 py-3 ${row.dismissed ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{row.title}</span>
        <span className={`badge h-5 text-[0.6875rem] ${need.tone}`}>{need.label}</span>
        <span className="text-xs text-fg-subtle">
          {row.dayNumber ? `Day ${row.dayNumber} · ${shortDate(row.date)}` : "Before you go"}
        </span>
      </div>
      <p className={`mt-0.5 text-sm tabular-nums ${row.dismissed ? "text-fg-muted" : due.tone}`}>
        {row.dismissed ? "Skipped: walk-in is fine" : due.text}
      </p>
      {(row.reason || row.how) && (
        <p className="mt-0.5 text-xs text-fg-muted">{[row.reason, row.how && `How: ${row.how}`].filter(Boolean).join(" · ")}</p>
      )}

      {row.links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {row.links.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="chip h-7 gap-1 px-2.5 text-xs"
            >
              {link.label} <ExternalLink className="size-3" aria-hidden />
            </a>
          ))}
        </div>
      )}

      {bookingOpen ? (
        <div className="mt-2 rounded-lg bg-surface px-3 py-3">
          <BookingForm
            tripId={tripId}
            itemKey={row.key}
            label={row.title}
            booking={booking ?? null}
            fallback={booking?.basis ?? null}
            kind={row.key.startsWith("stop:") ? "stop" : "cost"}
            currency={context.currency}
            travelers={context.travelers}
            nights={context.nights}
            days={context.days}
            people={context.people}
            onDone={() => setBookingOpen(false)}
          />
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <button type="button" className="link" onClick={() => setBookingOpen(true)}>
            {row.status === "booked" ? "Edit booking" : "Mark as booked"}
          </button>
          {row.status !== "booked" && (
            <button type="button" className="link-muted" disabled={saving} onClick={() => dismiss(!row.dismissed)}>
              {row.dismissed ? "Put it back on the list" : "Walk-in is fine"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
