"use client";

import { Check, ChevronDown, Lightbulb, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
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
  const { t } = useT();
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
      setError(t.trip.weather.loadFailed);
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
  const { t, locale } = useT();
  const w = t.trip.weather;

  if (loading) {
    return (
      <section className="card flex flex-col gap-1 p-4" aria-live="polite">
        <p className="stat-label flex items-center gap-2">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {w.title}
        </p>
        <p className="font-semibold">{w.checking}</p>
        <p className="text-sm text-fg-muted">{w.thenWear}</p>
      </section>
    );
  }

  if (!weather) {
    return (
      <section className="card flex flex-col gap-2 p-4">
        <p className="stat-label">{w.title}</p>
        <p role="alert" className="text-sm text-fg-muted">
          {error ?? w.none}
        </p>
        <button type="button" onClick={retry} className="btn btn-secondary btn-sm mt-auto self-start">
          <RotateCcw className="size-3.5" aria-hidden /> {w.tryAgain}
        </button>
      </section>
    );
  }

  const { clothing } = weather;
  return (
    <section className="card flex flex-col p-4" aria-label={w.label}>
      <p className="stat-label">{w.title}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-bold tabular-nums">
          <span className="sr-only">{w.srHigh}</span>
          {Math.round(weather.avgHighC)}°<span aria-hidden> / </span>
          <span className="sr-only">{w.srLow}</span>
          {Math.round(weather.avgLowC)}°
        </span>
        <span className="text-xs text-fg-muted" aria-hidden>
          {w.avgHighLow}
        </span>
      </p>
      <p className="mt-0.5 text-xs text-fg-muted">
        {fmt(w.typicalFor, { dates: formatDayMonthRange(weather.windowStart, weather.windowEnd, locale) })} ·{" "}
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
          {w.whatToWear}
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
    </section>
  );
}

/** The packing list and the tips for this plan. */
export function WeatherDetails({ weather }: { weather: TripWeather }) {
  const { clothing } = weather;
  const { t, locale } = useT();
  const w = t.trip.weather;
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <Temperature value={weather.avgHighC} label={w.avgHigh} />
        <Temperature value={weather.avgLowC} label={w.avgLow} />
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
        {fmt(w.averaged, {
          dates: formatDayMonthRange(weather.windowStart, weather.windowEnd, locale),
          years: weather.years,
        })}{" "}
        ·{" "}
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
