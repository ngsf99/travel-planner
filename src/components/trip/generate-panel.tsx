"use client";

import { AlertTriangle, Check, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { readNdjson } from "@/lib/ndjson";
import type { TripStatus } from "@/lib/trips/types";

const STALE_AFTER_MS = 6 * 60 * 1000;

type Props = {
  tripId: string;
  status: TripStatus;
  statusMessage: string | null;
  updatedAt: string;
};

/**
 * Shown until a trip has an itinerary. Starts planning for a new (draft) trip, streams
 * progress, and polls when another tab or an earlier visit is already planning it.
 */
export function GeneratePanel({ tripId, status, statusMessage, updatedAt }: Props) {
  const router = useRouter();
  const [running, setRunning] = useState(status === "draft");
  const [lines, setLines] = useState<string[]>(status === "draft" ? ["Starting…"] : []);
  const [error, setError] = useState<string | null>(
    status === "failed" ? (statusMessage ?? "Planning failed. Try again.") : null,
  );
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);
  const kickedOff = useRef(false);

  async function run() {
    try {
      const response = await fetch(`/api/trips/${tripId}/generate`, { method: "POST" });
      if (response.status === 409) {
        router.refresh(); // someone else is planning it, or it just finished
        return;
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Couldn't start planning.");
      }
      let finished = false;
      await readNdjson(response, (event) => {
        if (event.type === "status") setLines((prev) => [...prev, event.message]);
        else if (event.type === "error") setError(event.message);
        else if (event.type === "done") finished = true;
      });
      if (finished) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setRunning(false);
    }
  }

  function retry() {
    setError(null);
    setLines(["Starting…"]);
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
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [status, running, router]);

  // Elapsed-time counter.
  useEffect(() => {
    if (!running && status !== "generating") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, status]);

  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
  const stale = status === "generating" && !running && now - new Date(updatedAt).getTime() > STALE_AFTER_MS;
  const steps = lines.length ? lines : ["Planning is in progress…"];

  return (
    <section className="card mx-auto mt-8 max-w-xl">
      {error ? (
        <div className="card-body">
          <span className="flex size-10 items-center justify-center rounded-lg bg-danger-soft text-danger">
            <AlertTriangle className="size-5" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg">Planning didn&apos;t finish</h2>
          <p className="mt-1 text-fg-muted">{error}</p>
          <button type="button" onClick={retry} className="btn btn-primary mt-6">
            <RotateCcw className="size-4" aria-hidden /> Try again
          </button>
        </div>
      ) : running || status === "generating" ? (
        <>
          <div className="card-header">
            <div className="flex items-center gap-2.5">
              <LoaderCircle className="size-4 animate-spin text-accent" aria-hidden />
              <h2 className="text-base">Planning your trip</h2>
            </div>
            <span className="text-xs font-semibold text-fg-subtle tabular-nums">{elapsed}s</span>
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
            <p className="hint mt-5">Usually one to three minutes. You can leave this page; the plan is saved when it&apos;s done.</p>
            {stale && (
              <button type="button" onClick={retry} className="btn btn-secondary mt-4">
                <RotateCcw className="size-4" aria-hidden /> Seems stuck. Start over
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="card-body">
          <h2 className="text-lg">Ready to plan</h2>
          <button type="button" onClick={retry} className="btn btn-primary mt-4">
            <Sparkles className="size-4" aria-hidden /> Plan this trip
          </button>
        </div>
      )}
    </section>
  );
}
