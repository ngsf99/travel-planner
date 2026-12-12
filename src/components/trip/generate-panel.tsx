"use client";

import { AlertTriangle, Check, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { readNdjson } from "@/lib/ndjson";
import { markFinishing, watchTrip } from "@/lib/notify";
import type { TripStatus } from "@/lib/trips/types";

const STALE_AFTER_MS = 6 * 60 * 1000;

type Props = {
  tripId: string;
  /** The trip's name, for the "ready" notice. */
  name: string;
  status: TripStatus;
  statusMessage: string | null;
  updatedAt: string;
};

/**
 * Shown until a trip has an itinerary. Starts planning for a new (draft) trip, streams
 * progress, and polls when another tab or an earlier visit is already planning it.
 */
export function GeneratePanel({ tripId, name, status, statusMessage, updatedAt }: Props) {
  const router = useRouter();
  const { t } = useT();
  const g = t.trip.generate;
  const [running, setRunning] = useState(status === "draft");
  const [lines, setLines] = useState<string[]>(status === "draft" ? [g.starting] : []);
  const [error, setError] = useState<string | null>(status === "failed" ? (statusMessage ?? g.failed) : null);
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);
  const kickedOff = useRef(false);

  async function run() {
    // Lets the app say when it's done, even if the traveler leaves this page meanwhile.
    watchTrip({ id: tripId, name });
    try {
      const response = await fetch(`/api/trips/${tripId}/generate`, { method: "POST" });
      if (response.status === 409) {
        router.refresh(); // someone else is planning it, or it just finished
        return;
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? g.couldNotStart);
      }
      let finished = false;
      await readNdjson(response, (event) => {
        if (event.type === "status") setLines((prev) => [...prev, event.message]);
        else if (event.type === "error") setError(event.message);
        else if (event.type === "done") finished = true;
      });
      if (finished) {
        markFinishing(tripId);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : g.somethingWrong);
    } finally {
      setRunning(false);
    }
  }

  function retry() {
    setError(null);
    setLines([g.starting]);
    setRunning(true);
    void run();
  }

  // New trip: start planning once (guarded against React's dev double-invoke).
  useEffect(() => {
    if (status === "draft" && !kickedOff.current) {
      kickedOff.current = true;
      void run();
    }
    // run is recreated each render; we only want this on mount for draft trips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Planning elsewhere: refresh until it's done.
  useEffect(() => {
    if (status !== "generating" || running) return;
    watchTrip({ id: tripId, name });
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [status, running, router, tripId, name]);

  // Elapsed-time counter.
  useEffect(() => {
    if (!running && status !== "generating") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, status]);

  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
  const stale = status === "generating" && !running && now - new Date(updatedAt).getTime() > STALE_AFTER_MS;
  const steps = lines.length ? lines : [g.inProgress];

  return (
    <section className="card mx-auto mt-8 max-w-xl">
      {error ? (
        <div className="card-body">
          <span className="flex size-10 items-center justify-center rounded-lg bg-danger-soft text-danger">
            <AlertTriangle className="size-5" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg">{g.didNotFinish}</h2>
          <p className="mt-1 text-fg-muted">{error}</p>
          <button type="button" onClick={retry} className="btn btn-primary mt-6">
            <RotateCcw className="size-4" aria-hidden /> {g.tryAgain}
          </button>
        </div>
      ) : running || status === "generating" ? (
        <>
          <div className="card-header">
            <div className="flex items-center gap-2.5">
              <LoaderCircle className="size-4 animate-spin text-accent" aria-hidden />
              <h2 className="text-base">{g.planning}</h2>
            </div>
            <span className="text-xs font-semibold text-fg-subtle tabular-nums">{fmt(g.seconds, { count: elapsed })}</span>
          </div>
          <div className="card-body">
            <ol className="space-y-2.5" aria-live="polite">
              {steps.map((line, i) => {
                const current = i === steps.length - 1;
                return (
                  <li key={`${i}-${line}`} className={`flex items-center gap-2.5 ${current ? "text-fg" : "text-fg-subtle"}`}>
                    {current ? (
                      <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />
                    ) : (
                      <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                    )}
                    {line}
                  </li>
                );
              })}
            </ol>
            <p className="hint mt-5">{g.hint}</p>
            {stale && (
              <button type="button" onClick={retry} className="btn btn-secondary mt-4">
                <RotateCcw className="size-4" aria-hidden /> {g.stuck}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="card-body">
          <h2 className="text-lg">{g.ready}</h2>
          <button type="button" onClick={retry} className="btn btn-primary mt-4">
            <Sparkles className="size-4" aria-hidden /> {g.plan}
          </button>
        </div>
      )}
    </section>
  );
}
