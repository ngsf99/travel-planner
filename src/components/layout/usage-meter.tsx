"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { formatDayMonth } from "@/lib/dates";
import { lowestLeft, type UsageReport } from "@/lib/usage/types";

// One shared copy of this month's numbers for every meter on the page (the rail, the phone menu
// and the profile page), fetched from /api/usage.
type State = { report: UsageReport | null; loading: boolean; failed: boolean };
let state: State = { report: null, loading: false, failed: false };
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

/** Fetches this month's numbers again (one request at a time). */
export function refreshUsage(): Promise<void> {
  inFlight ??= (async () => {
    set({ loading: true, failed: false });
    try {
      const response = await fetch("/api/usage", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      set({ report: (await response.json()) as UsageReport, loading: false });
    } catch {
      set({ loading: false, failed: true });
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

const SERVER_STATE: State = { report: null, loading: false, failed: false };

function useUsage(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => SERVER_STATE,
  );
}

/**
 * The rail footer's card: "Usage this month · 98%", a bar, and when it resets. Collapsed, only
 * the % and the bar stay. Also at the bottom of the phone menu.
 */
export function UsageRailCard() {
  const { t, locale } = useT();
  const u = t.usage;
  const { report, failed } = useUsage();

  // Fetch on first show, and again when the traveler comes back to the tab.
  useEffect(() => {
    if (!state.report) void refreshUsage();
    const onFocus = () => void refreshUsage();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  if (!report) {
    return failed ? null : <div className="skeleton h-[4.25rem] rail-mini:h-9" aria-label={u.loading} />;
  }

  const left = lowestLeft(report);
  const note = fmt(u.railNote, { date: formatDayMonth(report.resetsOn, locale) });
  return (
    <div
      title={`${u.title} · ${fmt(u.left, { percent: left })} · ${note}`}
      className="rounded-md bg-surface p-2.5 shadow-xs rail-mini:bg-transparent rail-mini:px-1 rail-mini:py-1.5 rail-mini:shadow-none"
    >
      <div className="flex items-baseline justify-between gap-2 rail-mini:justify-center">
        <span className="truncate text-xs text-fg-muted rail-mini:sr-only">{u.title}</span>
        <span className="text-sm font-semibold tabular-nums rail-mini:text-xs">{left}%</span>
      </div>
      <Bar left={left} className="mt-1.5 h-1.5" />
      <p className="mt-1.5 truncate text-xs text-fg-subtle rail-mini:sr-only">{note}</p>
    </div>
  );
}

function Bar({ left, className }: { left: number; className: string }) {
  return (
    <div className={`rounded-full bg-surface-muted rail-mini:bg-surface ${className}`}>
      <div
        className={`h-full rounded-full ${left <= 0 ? "bg-danger" : left < 25 ? "bg-warning" : "grad-fresh"}`}
        style={{ width: `${left <= 0 ? 100 : Math.max(3, left)}%` }}
      />
    </div>
  );
}

/** This month's usage on the profile page. */
export function UsageCard() {
  const { t } = useT();
  useEffect(() => {
    void refreshUsage();
  }, []);
  return (
    <section id="usage" aria-labelledby="usage-title" className="card mt-4 p-5">
      <h2 id="usage-title" className="text-md">
        {t.usage.title}
      </h2>
      <div className="mt-3">
        <UsageDetails />
      </div>
    </section>
  );
}

function UsageDetails() {
  const { t, locale } = useT();
  const u = t.usage;
  const { report, failed } = useUsage();

  if (!report) {
    return failed ? (
      <div className="flex items-center gap-3 text-sm text-fg-muted">
        {u.failed}
        <button type="button" onClick={() => void refreshUsage()} className="btn btn-secondary btn-sm">
          <RotateCcw className="size-3.5" aria-hidden /> {u.retry}
        </button>
      </div>
    ) : (
      <div className="space-y-3" aria-label={u.loading}>
        <div className="skeleton h-8 w-32" />
        <div className="skeleton h-2" />
        <div className="skeleton h-4 w-2/3" />
      </div>
    );
  }

  const left = lowestLeft(report);
  return (
    <div>
      <p className="text-3xl font-bold tabular-nums">{fmt(u.left, { percent: left })}</p>
      <Bar left={left} className="mt-3 h-2" />
      <p className="mt-3 text-sm text-fg-muted">
        {u.shared} {fmt(u.resetsOn, { date: formatDayMonth(report.resetsOn, locale) })}
      </p>
    </div>
  );
}
