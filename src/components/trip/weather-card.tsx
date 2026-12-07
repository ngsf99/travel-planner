"use client";

import { Check, ChevronDown, Lightbulb, LoaderCircle, RotateCcw, Shirt, Thermometer } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatDayMonthRange } from "@/lib/dates";
import { loadTripWeather } from "@/lib/trips/actions";
import type { TripWeather } from "@/lib/trips/types";

type Props = { tripId: string; initial: TripWeather | null };

/**
 * Typical temperatures for the trip's dates and what to wear. The first time a planned trip
 * is opened this works it out (Open-Meteo, then one short Claude call) and saves it.
 */
export function WeatherCard({ tripId, initial }: Props) {
  const [weather, setWeather] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(initial === null);
  const started = useRef(false);

  async function load() {
    try {
      const result = await loadTripWeather(tripId);
      if ("weather" in result) setWeather(result.weather);
      else setError(result.error);
    } catch {
      setError("Couldn't load the weather. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function retry() {
    setError(null);
    setLoading(true);
    void load();
  }

  // Not worked out yet: do it once (guarded against React's dev double-invoke).
  useEffect(() => {
    if (initial || started.current) return;
    started.current = true;
    void load();
    // load is recreated each render; this should only run on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  if (loading) {
    return (
      <section className="card flex items-center gap-3.5 px-4 py-3.5 sm:px-5" aria-live="polite">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
          <LoaderCircle className="size-5 animate-spin" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">Checking typical temperatures…</p>
          <p className="text-sm text-fg-muted">Then what to wear for your plan.</p>
        </div>
      </section>
    );
  }

  if (!weather) {
    return (
      <section className="card flex flex-wrap items-center gap-3.5 px-4 py-3.5 sm:px-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-fg-muted">
          <Thermometer className="size-5" aria-hidden />
        </span>
        <p role="alert" className="min-w-0 flex-1 text-fg-muted">
          {error ?? "No weather for this trip yet."}
        </p>
        <button type="button" onClick={retry} className="btn btn-secondary btn-sm">
          <RotateCcw className="size-3.5" aria-hidden /> Try again
        </button>
      </section>
    );
  }

  const { clothing } = weather;
  return (
    <section
      className="grad-warm overflow-hidden rounded-xl"
      aria-label="Typical temperatures and what to wear"
    >
      <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-accent-strong">
          <Thermometer className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
            <Temperature value={weather.avgHighC} label="avg high" />
            <Temperature value={weather.avgLowC} label="avg low" />
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">
            Typical for {formatDayMonthRange(weather.windowStart, weather.windowEnd)}, averaged over the last{" "}
            {weather.years} years ·{" "}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="link-muted underline">
              Open-Meteo
            </a>
          </p>
        </div>
      </div>

      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-fg/5 sm:px-5 [&::-webkit-details-marker]:hidden">
          <Shirt className="size-4 shrink-0 text-fg-muted" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">What to wear</span>
            {clothing.summary && <span className="text-fg-muted"> · {clothing.summary}</span>}
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="space-y-3 px-4 pb-4 sm:px-5">
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {clothing.wear.map((item) => (
              <li key={item} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          {clothing.tips.length > 0 && (
            <ul className="space-y-1.5 rounded-lg bg-surface px-3 py-2.5">
              {clothing.tips.map((tip) => (
                <li key={tip} className="flex gap-2 text-sm text-fg-muted">
                  <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                  {tip}
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </section>
  );
}

function Temperature({ value, label }: { value: number; label: string }) {
  return (
    <span>
      <span className="text-xl font-bold tabular-nums">{Math.round(value)}°C</span>{" "}
      <span className="text-sm text-fg-muted">{label}</span>
    </span>
  );
}
