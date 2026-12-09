"use client";

import { Check, ChevronDown, Lightbulb, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatDayMonthRange } from "@/lib/dates";
import { loadTripWeather } from "@/lib/trips/actions";
import type { TripWeather } from "@/lib/trips/types";

export type WeatherState = {
  weather: TripWeather | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
};

/**
 * Typical temperatures for the trip's dates and what to wear. The first time a planned trip
 * is opened this works it out (Open-Meteo, then one short AI call) and saves it. Shared by the
 * tile and the details panel.
 */
export function useTripWeather(tripId: string, initial: TripWeather | null, enabled: boolean): WeatherState {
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
    if (!enabled || initial || started.current) return;
    started.current = true;
    void load();
    // load is recreated each render; this should only run once the trip is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, initial]);

  return { weather, error, loading, retry };
}

type TileProps = { state: WeatherState; open: boolean; controls: string; onToggle: () => void };

/** The weather at a glance: average high and low, the dates they're for, and one line on what to wear. */
export function WeatherTile({ state, open, controls, onToggle }: TileProps) {
  const { weather, error, loading, retry } = state;

  if (loading) {
    return (
      <section className="card flex flex-col gap-1 p-4" aria-live="polite">
        <p className="stat-label flex items-center gap-2">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Typical weather
        </p>
        <p className="font-semibold">Checking typical temperatures…</p>
        <p className="text-sm text-fg-muted">Then what to wear for your plan.</p>
      </section>
    );
  }

  if (!weather) {
    return (
      <section className="card flex flex-col gap-2 p-4">
        <p className="stat-label">Typical weather</p>
        <p role="alert" className="text-sm text-fg-muted">
          {error ?? "No weather for this trip yet."}
        </p>
        <button type="button" onClick={retry} className="btn btn-secondary btn-sm mt-auto self-start">
          <RotateCcw className="size-3.5" aria-hidden /> Try again
        </button>
      </section>
    );
  }

  const { clothing } = weather;
  return (
    <section className="card flex flex-col p-4" aria-label="Typical temperatures and what to wear">
      <p className="stat-label">Typical weather</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-bold tabular-nums">
          <span className="sr-only">Average high </span>
          {Math.round(weather.avgHighC)}°<span aria-hidden> / </span>
          <span className="sr-only">, average low </span>
          {Math.round(weather.avgLowC)}°
        </span>
        <span className="text-xs text-fg-muted" aria-hidden>
          avg high / low, °C
        </span>
      </p>
      <p className="mt-0.5 text-xs text-fg-muted">
        Typical for {formatDayMonthRange(weather.windowStart, weather.windowEnd)} ·{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="link-muted underline">
          Open-Meteo
        </a>
      </p>
      {clothing.summary && <p className="mt-2 line-clamp-3 text-sm">{clothing.summary}</p>}
      <div className="mt-auto pt-3">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-expanded={open}
          aria-controls={controls}
          onClick={onToggle}
        >
          What to wear
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
    </section>
  );
}

/** The packing list and the tips for this plan. */
export function WeatherDetails({ weather }: { weather: TripWeather }) {
  const { clothing } = weather;
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <Temperature value={weather.avgHighC} label="avg high" />
        <Temperature value={weather.avgLowC} label="avg low" />
      </p>
      {clothing.summary && <p>{clothing.summary}</p>}
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {clothing.wear.map((item) => (
          <li key={item} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
      {clothing.tips.length > 0 && (
        <ul className="panel-muted space-y-1.5 px-3 py-2.5">
          {clothing.tips.map((tip) => (
            <li key={tip} className="flex gap-2 text-sm text-fg-muted">
              <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              {tip}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-fg-muted">
        Typical for {formatDayMonthRange(weather.windowStart, weather.windowEnd)}, averaged over the last {weather.years}{" "}
        years, not a forecast ·{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="link-muted underline">
          Open-Meteo
        </a>
      </p>
    </div>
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
