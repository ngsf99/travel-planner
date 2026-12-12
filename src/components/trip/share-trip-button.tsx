"use client";

import { CalendarPlus, Check, Copy, Download, ExternalLink, Link2, LoaderCircle, RefreshCw, Share2, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { useLocalePath, useT } from "@/i18n/client";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { fmt, plural } from "@/i18n/format";
import { authClient } from "@/lib/auth/client";
import { removeGoogleCalendar, setTripSharing, syncGoogleCalendar } from "@/lib/trips/actions";
import type { TripMeta } from "@/lib/trips/types";

import { ExpenseSheet } from "./expense-form";

type Props = {
  tripId: string;
  shareToken: string | null;
  /** Book-ahead items still to book, which the calendar file can include as reminders. */
  reminderCount: number;
  /** The trip's calendar in the owner's Google Calendar, once added. */
  googleCalendar: TripMeta["googleCalendar"];
  /** Whether the owner's Google account has granted calendar access. */
  calendarConnected: boolean;
  startDate: string;
};

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
/** Query flag set when Google sends the traveler back after granting calendar access. */
const RETURN_FLAG = "gcal";

const noSubscribe = () => () => {};

/**
 * "Share" in the trip header: a read-only link for the people you travel with (no sign-in), and
 * the trip as a calendar file with its booking deadlines.
 */
export function ShareTripButton(props: Props) {
  const searchParams = useSearchParams();
  // Back from Google's consent screen: reopen the dialog, which carries on adding the trip.
  const returning = searchParams.get(RETURN_FLAG);
  const [open, setOpen] = useState(returning !== null);
  const { t } = useT();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary btn-sm">
        <Share2 className="size-4" aria-hidden />
        {t.trip.share.button}
      </button>
      {open && (
        <ExpenseSheet onClose={() => setOpen(false)}>
          <ShareDialog {...props} returning={returning} onClose={() => setOpen(false)} />
        </ExpenseSheet>
      )}
    </>
  );
}

function ShareDialog({
  tripId,
  shareToken,
  reminderCount,
  googleCalendar,
  calendarConnected,
  startDate,
  returning,
  onClose,
}: Props & { returning: string | null; onClose: () => void }) {
  const { t, locale } = useT();
  const s = t.trip.share;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [reminders, setReminders] = useState(reminderCount > 0 && returning !== "0");
  // The link uses the address the app is open on (no server-side base URL needed). It has no
  // language prefix, so each companion sees the page in their own language.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const shareUrl = shareToken ? `${origin}/share/${shareToken}` : null;

  const run = (mode: "on" | "renew" | "off") =>
    startTransition(async () => {
      setError(null);
      setCopied(false);
      const result = await setTripSharing(tripId, mode);
      if ("error" in result) setError(result.error);
    });

  const copy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setError(s.copyFailed);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{s.title}</h2>
        <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label={s.close}>
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <section aria-labelledby="share-link-title" className="space-y-2.5">
        <h3 id="share-link-title" className="flex items-center gap-2 font-semibold">
          <Link2 className="size-4 text-accent-strong" aria-hidden />
          {s.linkTitle}
        </h3>
        <p className="text-sm text-fg-muted">{s.linkLead}</p>
        {shareUrl ? (
          <>
            <div className="flex gap-2">
              <input
                readOnly
                value={shareUrl}
                aria-label={s.linkLabel}
                onFocus={(e) => e.currentTarget.select()}
                className="input min-w-0 flex-1 text-sm"
              />
              <button type="button" onClick={copy} className="btn btn-primary btn-sm shrink-0">
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? s.copied : s.copy}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <a href={shareUrl} target="_blank" rel="noreferrer" className="link flex items-center gap-1">
                {s.open} <ExternalLink className="size-3.5" aria-hidden />
              </a>
              <button type="button" disabled={pending} onClick={() => run("renew")} className="link-muted">
                {s.renew}
              </button>
              <button type="button" disabled={pending} onClick={() => run("off")} className="link-muted hover:text-danger">
                {s.stop}
              </button>
              {pending && <LoaderCircle className="size-4 animate-spin text-fg-subtle" aria-label={s.saving} />}
            </div>
          </>
        ) : (
          <button type="button" disabled={pending} onClick={() => run("on")} className="btn btn-primary btn-sm">
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
            {s.create}
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </section>

      <section aria-labelledby="share-calendar-title" className="space-y-2.5">
        <h3 id="share-calendar-title" className="flex items-center gap-2 font-semibold">
          <CalendarPlus className="size-4 text-accent-strong" aria-hidden />
          {s.calendarTitle}
        </h3>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={reminders}
            onChange={(e) => setReminders(e.target.checked)}
            disabled={reminderCount === 0}
            className="mt-0.5"
          />
          <span>
            {s.reminders}
            <span className="block text-fg-subtle">
              {reminderCount === 0 ? s.noReminders : plural(locale, s.reminderCount, reminderCount)}
            </span>
          </span>
        </label>

        <GoogleCalendar
          tripId={tripId}
          reminders={reminders}
          calendar={googleCalendar}
          connected={calendarConnected}
          startDate={startDate}
          returning={returning}
        />

        <div className="space-y-1.5 pt-1">
          <a
            href={`/api/trips/${tripId}/calendar.ics${reminders ? "" : "?reminders=0"}`}
            download
            className="btn btn-ghost btn-sm -ml-3"
          >
            <Download className="size-4" aria-hidden />
            {s.download}
          </a>
          <p className="hint">{s.downloadHint}</p>
        </div>
        {shareUrl && (
          <p className="hint">{s.companions}</p>
        )}
      </section>
    </div>
  );
}

/** "12 Dec, 14:05" in the traveler's own time zone. */
function syncedText(iso: string, locale: Locale): string {
  return new Date(iso).toLocaleString(INTL_LOCALE[locale], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Adds the trip straight into Google Calendar as its own calendar, or brings it up to date. The
 * first time, Google asks for permission to manage calendars this app creates (nothing else).
 */
function GoogleCalendar({
  tripId,
  reminders,
  calendar,
  connected,
  startDate,
  returning,
}: {
  tripId: string;
  reminders: boolean;
  calendar: TripMeta["googleCalendar"];
  connected: boolean;
  startDate: string;
  returning: string | null;
}) {
  const router = useRouter();
  const { t, locale } = useT();
  const g = t.trip.share.google;
  const href = useLocalePath();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string; reconnect?: boolean } | null>(() =>
    returning === "denied"
      ? { tone: "error", text: g.denied }
      : returning && !connected
        ? { tone: "error", text: g.notGranted, reconnect: true }
        : null,
  );
  const resumed = useRef(false);

  const connect = async () => {
    setStatus(null);
    // Google sends the traveler back here; the flag says to carry on (and whether with reminders).
    const back = href(`/trips/${tripId}?${RETURN_FLAG}=${reminders ? "1" : "0"}`);
    const { error } = await authClient.linkSocial({
      provider: "google",
      scopes: [CALENDAR_SCOPE],
      callbackURL: back,
      errorCallbackURL: href(`/trips/${tripId}?${RETURN_FLAG}=denied`),
      // A refresh token, so the app can update the calendar later without asking again.
      additionalParams: { access_type: "offline", prompt: "consent" },
    });
    if (error) setStatus({ tone: "error", text: error.message ?? g.openFailed });
  };

  const sync = (withReminders: boolean) =>
    startTransition(async () => {
      setStatus(null);
      const result = await syncGoogleCalendar(tripId, { reminders: withReminders });
      if ("error" in result) {
        setStatus({ tone: "error", text: result.error, reconnect: result.reason === "connect" });
        return;
      }
      const changes = [
        result.added && fmt(g.added, { count: result.added }),
        result.updated && fmt(g.updated, { count: result.updated }),
        result.removed && fmt(g.removed, { count: result.removed }),
      ].filter(Boolean);
      setStatus({
        tone: "ok",
        text: changes.length ? fmt(g.doneWith, { changes: changes.join(t.common.listSep) }) : g.done,
      });
    });

  // Back from Google: drop the flag from the address, then add the trip if access was granted.
  useEffect(() => {
    if (!returning || resumed.current) return;
    resumed.current = true;
    router.replace(href(`/trips/${tripId}`), { scroll: false });
    if (returning !== "denied" && connected) sync(returning !== "0");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on return from Google
  }, []);

  const add = () => (connected ? sync(reminders) : connect());
  const [y, m, d] = startDate.split("-").map(Number);
  const openUrl = `https://calendar.google.com/calendar/r/week/${y}/${m}/${d}`;

  return (
    <div className="panel-muted space-y-2.5 rounded-lg p-3.5">
      <div className="flex items-center gap-2.5">
        <GoogleCalendarMark />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">{g.name}</p>
          <p className="text-fg-muted">
            {calendar
              ? `${g.inCalendar}${calendar.syncedAt ? fmt(g.updatedAt, { when: syncedText(calendar.syncedAt, locale) }) : ""}`
              : g.adds}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" disabled={pending} onClick={add} className="btn btn-primary btn-sm">
          {pending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : calendar ? (
            <RefreshCw className="size-4" aria-hidden />
          ) : (
            <CalendarPlus className="size-4" aria-hidden />
          )}
          {pending ? (calendar ? g.updating : g.adding) : calendar ? g.update : g.add}
        </button>
        {calendar && (
          <>
            <a href={openUrl} target="_blank" rel="noreferrer" className="link flex items-center gap-1 text-sm">
              {g.open} <ExternalLink className="size-3.5" aria-hidden />
            </a>
            <button
              type="button"
              disabled={pending}
              className="link-muted text-sm hover:text-danger"
              onClick={() => {
                if (!window.confirm(g.removeConfirm)) return;
                startTransition(async () => {
                  setStatus(null);
                  const result = await removeGoogleCalendar(tripId);
                  if (result.error) setStatus({ tone: "error", text: result.error, reconnect: result.reason === "connect" });
                  else setStatus({ tone: "ok", text: g.removedOk });
                });
              }}
            >
              {g.remove}
            </button>
          </>
        )}
      </div>

      {!connected && !calendar && (
        <p className="hint">{g.permission}</p>
      )}
      {calendar && !status && (
        <p className="hint">{g.changed}</p>
      )}
      {status && (
        <p role={status.tone === "error" ? "alert" : "status"} className={`text-sm ${status.tone === "error" ? "text-danger" : "text-success"}`}>
          {status.text}
          {status.reconnect && (
            <>
              {" "}
              <button type="button" onClick={connect} className="link font-semibold">
                {g.connect}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function GoogleCalendarMark() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface shadow-sm" aria-hidden>
      <svg viewBox="0 0 24 24" className="size-5">
        <rect x="3" y="4" width="18" height="17" rx="2.5" fill="none" stroke="#4285F4" strokeWidth="2" />
        <path d="M3 9h18" stroke="#4285F4" strokeWidth="2" />
        <path d="M8 2.5v3M16 2.5v3" stroke="#34A853" strokeWidth="2" strokeLinecap="round" />
        <text x="12" y="18.5" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#EA4335" fontFamily="sans-serif">
          31
        </text>
      </svg>
    </span>
  );
}
