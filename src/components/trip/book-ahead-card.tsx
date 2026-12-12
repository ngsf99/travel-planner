"use client";

import { ChevronDown, ExternalLink, LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { useT } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { shortDate } from "@/lib/budget/payment-text";
import { setBookAheadDismissed } from "@/lib/trips/actions";
import type { BookAheadRow, PaymentItem, Person } from "@/lib/trips/types";

import { BookingForm } from "./booking-form";

type Props = {
  tripId: string;
  rows: BookAheadRow[];
  /** "loading" while the advice is being worked out, an error message, or null. */
  status: string | null;
  /** Bookings by key, to edit one from here. */
  bookings: Record<string, PaymentItem>;
  context: { currency: string; travelers: number; nights: number; days: number; people: Person[] };
};

const NEED_TONE = { must: "badge-danger", recommended: "badge-warning" } as const;

/** "Book now: the usual window has passed", "Book by 12 Mar · opens 9 Mar 10:00 JST", "Booked ✓". */
function when(row: BookAheadRow, t: Dictionary, locale: Locale): { text: string; tone: string } {
  const b = t.trip.bookAhead;
  if (row.status === "booked") return { text: b.booked, tone: "text-success" };
  const opens = row.opensOn
    ? fmt(b.opens, { date: `${shortDate(row.opensOn, locale)}${row.opensAt ? ` ${row.opensAt}` : ""}` })
    : "";
  if (row.status === "late") return { text: fmt(b.late, { date: shortDate(row.bookBy, locale) }), tone: "text-danger" };
  return {
    text: fmt(b.bookBy, { date: shortDate(row.bookBy, locale), opens }),
    tone: row.status === "soon" ? "text-warning" : "text-fg-muted",
  };
}

/** The book-ahead list split into what's still to do and what's settled. */
function split(rows: BookAheadRow[]) {
  return {
    todo: rows.filter((r) => !r.dismissed && r.status !== "booked"),
    done: rows.filter((r) => r.dismissed || r.status === "booked"),
  };
}

type TileProps = Pick<Props, "rows" | "status"> & { open: boolean; controls: string; onToggle: () => void };

/** How many of them the tile lists. */
const TILE_ROWS = 3;

/**
 * What to book before the trip so it doesn't sell out, at a glance: how many are left, which are
 * late, and the next few with their book-by dates.
 */
export function BookAheadTile({ rows, status, open, controls, onToggle }: TileProps) {
  const { t, locale } = useT();
  const b = t.trip.bookAhead;
  const { todo, done } = split(rows);
  const late = todo.filter((r) => r.status === "late").length;
  const checking = status === "loading" && rows.length === 0;

  return (
    <section id="book-ahead" className="card flex flex-col p-4" aria-label={b.title}>
      <div className="flex items-center gap-2">
        <p className="stat-label flex min-w-0 flex-1 items-center gap-2">
          {checking && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {b.title}
        </p>
        {late > 0 ? (
          <span className="badge badge-danger shrink-0">{fmt(b.lateCount, { count: late })}</span>
        ) : (
          todo.length > 0 && <span className="badge badge-warning shrink-0">{fmt(b.toBook, { count: todo.length })}</span>
        )}
      </div>

      {todo.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {todo.slice(0, TILE_ROWS).map((row) => (
            <li key={row.key} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate" title={row.title}>
                {row.title}
              </span>
              <span
                className={`shrink-0 text-xs font-semibold tabular-nums ${
                  row.status === "late" ? "text-danger" : row.status === "soon" ? "text-warning" : "text-fg-muted"
                }`}
              >
                {row.status === "late" ? b.bookNow : fmt(b.by, { date: shortDate(row.bookBy, locale) })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-fg-muted">
          {checking ? b.checking : rows.length ? b.allBooked : b.nothing}
        </p>
      )}
      {todo.length > 0 && (todo.length > TILE_ROWS || done.length > 0) && (
        <p className="mt-1.5 text-xs text-fg-subtle">
          {[
            todo.length > TILE_ROWS && fmt(b.andMore, { count: todo.length - TILE_ROWS }),
            done.length > 0 && fmt(b.settled, { count: done.length }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-auto pt-3">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={open}
            aria-controls={controls}
            onClick={onToggle}
          >
            {todo.length > 0 ? b.howToBook : b.seeList}
            <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          </button>
        </div>
      )}
      {status && status !== "loading" && <p className="mt-2 text-xs text-warning">{status}</p>}
    </section>
  );
}

/**
 * The full list: restaurants, timed tickets, tours and the stay, with a book-by date from the day
 * it's for, how to book, and links to search for it.
 */
export function BookAheadDetails({ tripId, rows, status, bookings, context }: Props) {
  const { t } = useT();
  const b = t.trip.bookAhead;
  const { todo, done } = split(rows);

  return (
    <div>
      {todo.length > 0 && (
        <ul className="list-panels">
          {todo.map((row) => (
            <Row key={row.key} tripId={tripId} row={row} booking={bookings[row.key]} context={context} />
          ))}
        </ul>
      )}
      {todo.length === 0 && <p className="text-fg-muted">{b.allBooked}</p>}
      {done.length > 0 && (
        <details className="mt-3" open={todo.length === 0}>
          <summary className="link-muted cursor-pointer text-sm">{fmt(b.doneList, { count: done.length })}</summary>
          <ul className="list-panels mt-2">
            {done.map((row) => (
              <Row key={row.key} tripId={tripId} row={row} booking={bookings[row.key]} context={context} />
            ))}
          </ul>
        </details>
      )}
      <p className="hint mt-3">
        {b.disclaimer}
        {status === "loading" && rows.length > 0 && b.updating}
      </p>
    </div>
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
  const { t, locale } = useT();
  const b = t.trip.bookAhead;
  const [bookingOpen, setBookingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const due = when(row, t, locale);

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
        <span className={`badge h-5 text-[0.6875rem] ${NEED_TONE[row.need]}`}>{row.need === "must" ? b.must : b.recommended}</span>
        <span className="text-xs text-fg-subtle">
          {row.dayNumber ? fmt(b.dayDate, { day: row.dayNumber, date: shortDate(row.date, locale) }) : b.beforeYouGo}
        </span>
      </div>
      <p className={`mt-0.5 text-sm tabular-nums ${row.dismissed ? "text-fg-muted" : due.tone}`}>
        {row.dismissed ? b.skipped : due.text}
      </p>
      {(row.reason || row.how) && (
        <p className="mt-0.5 text-xs text-fg-muted">{[row.reason, row.how && fmt(b.how, { how: row.how })].filter(Boolean).join(" · ")}</p>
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
              {link.label === "Search" ? b.search : link.label === "Google Maps" ? t.trip.timeline.googleMaps : link.label}{" "}
              <ExternalLink className="size-3" aria-hidden />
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
            {row.status === "booked" ? b.editBooking : b.markBooked}
          </button>
          {row.status !== "booked" && (
            <button type="button" className="link-muted" disabled={saving} onClick={() => dismiss(!row.dismissed)}>
              {row.dismissed ? b.putBack : b.walkIn}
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
