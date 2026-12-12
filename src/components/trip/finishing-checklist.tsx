"use client";

import { AlertTriangle, Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { refreshUsage } from "@/components/layout/usage-meter";
import { useLocalePath, useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { clearFinishing, isFinishing, systemNotify } from "@/lib/notify";

export type FinishingKey = "plan" | "map" | "travel" | "hours" | "weather" | "prices" | "bookAhead";
export type FinishingState = "done" | "loading" | "error";
export type FinishingItem = { key: FinishingKey; state: FinishingState };

/** How long "All done" stays before the checklist goes. */
const DONE_SHOWN_MS = 4000;

/** A background fill's status ("loading", an error message or null) as a checklist state. */
export function fillState(status: string | null): FinishingState {
  if (status === "loading") return "loading";
  return status ? "error" : "done";
}

const noSubscribe = () => () => {};

/**
 * Right after a trip is planned, its page works out travel times, opening hours, weather, prices
 * and booking advice in the background. This lists them as they finish and, once all are in,
 * sends a "fully ready" notification if the tab is in the background. Shown only for a trip
 * whose plan just finished in this browser (lib/notify.ts#markFinishing).
 */
export function FinishingChecklist({ tripId, name, items }: { tripId: string; name: string; items: FinishingItem[] }) {
  const { t } = useT();
  const toPath = useLocalePath();
  const f = t.notify.finishing;
  // sessionStorage only exists in the browser: false while rendering on the server and hydrating.
  const flagged = useSyncExternalStore(noSubscribe, () => isFinishing(tripId), () => false);
  const [hidden, setHidden] = useState(false);
  const notified = useRef(false);
  const done = items.filter((item) => item.state !== "loading").length;
  const allDone = done === items.length;

  const title = fmt(t.notify.fullyReady, { name });
  const body = t.notify.fullyReadyBody;
  const url = toPath(`/trips/${tripId}`);

  useEffect(() => {
    if (!flagged || !allDone) return;
    if (!notified.current) {
      notified.current = true;
      systemNotify(title, body, url, `trip-${tripId}`);
      void refreshUsage();
    }
    const timer = window.setTimeout(() => {
      clearFinishing(tripId);
      setHidden(true);
    }, DONE_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [flagged, allDone, tripId, title, body, url]);

  if (!flagged || hidden) return null;

  return (
    <section aria-labelledby="finishing-title" className="card p-4" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <h2 id="finishing-title" className="flex items-center gap-2 text-base">
          {allDone ? (
            <Check className="size-4 text-success" aria-hidden />
          ) : (
            <LoaderCircle className="size-4 animate-spin text-accent" aria-hidden />
          )}
          {allDone ? f.done : f.title}
        </h2>
        <span className="text-xs font-semibold text-fg-subtle tabular-nums">
          {fmt(f.count, { done, total: items.length })}
        </span>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-surface-muted">
        <div
          className="h-full rounded-full grad-fresh motion-safe:transition-[width] motion-safe:duration-500"
          style={{ width: `${(done / items.length) * 100}%` }}
        />
      </div>
      <ul className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className={`flex items-center gap-2 ${item.state === "loading" ? "text-fg-muted" : ""}`}>
            {item.state === "done" && <Check className="size-3.5 shrink-0 text-success" aria-hidden />}
            {item.state === "loading" && <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden />}
            {item.state === "error" && <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden />}
            {f[item.key]}
          </li>
        ))}
      </ul>
      {!allDone && <p className="hint mt-3">{f.keepOpen}</p>}
    </section>
  );
}
