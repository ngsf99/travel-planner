"use client";

/* eslint-disable @next/next/no-img-element -- photos come from an auth-gated redirect route */

import { Clock, ExternalLink, Lightbulb, Star, Wallet } from "lucide-react";
import { useEffect, useRef } from "react";

import type { PlaceInfo, SnapshotActivity, SnapshotDay } from "@/lib/trips/types";

import { CATEGORY } from "./category";

type Props = {
  day: SnapshotDay;
  places: Record<string, PlaceInfo>;
  numbers: Map<string, number>;
  focusId: string | null;
  onFocus: (id: string) => void;
};

export function DayTimeline({ day, places, numbers, focusId, onFocus }: Props) {
  const count = day.activities.length;
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-lg">{day.title}</h2>
          {day.summary && <p className="mt-0.5 text-fg-muted">{day.summary}</p>}
        </div>
        <span className="badge shrink-0 tabular-nums">
          {count} stop{count === 1 ? "" : "s"}
        </span>
      </div>

      {count === 0 ? (
        <p className="px-5 py-12 text-center text-fg-muted">Nothing planned for this day yet. Ask in the chat to add something.</p>
      ) : (
        <ol className="divide-y">
          {day.activities.map((activity) => (
            <ActivityRow
              key={activity.id}
              activity={activity}
              place={activity.placeId ? places[activity.placeId] : undefined}
              number={numbers.get(activity.id)}
              focused={focusId === activity.id}
              onFocus={() => onFocus(activity.id)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function ActivityRow({
  activity,
  place,
  number,
  focused,
  onFocus,
}: {
  activity: SnapshotActivity;
  place?: PlaceInfo;
  number?: number;
  focused: boolean;
  onFocus: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const meta = CATEGORY[activity.category];
  const Icon = meta.icon;

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [focused]);

  return (
    <li
      ref={ref}
      onClick={onFocus}
      className={`relative grid cursor-pointer grid-cols-[3rem_minmax(0,1fr)] gap-x-3 px-4 py-4 transition-colors sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] sm:px-5 ${
        focused ? "bg-accent-soft/60" : "hover:bg-surface-muted/60"
      }`}
    >
      {focused && <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-accent" />}

      <div className="pt-0.5 text-xs leading-5 font-semibold tabular-nums">
        <div className="text-fg">{activity.startTime ?? ""}</div>
        <div className="text-fg-subtle">{activity.endTime ?? ""}</div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {number !== undefined && (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fg text-[0.6875rem] font-semibold text-surface tabular-nums">
              {number}
            </span>
          )}
          <h3 className="text-base leading-snug">{activity.title}</h3>
          <span className={`badge h-5 ${meta.tone}`}>
            <Icon className="size-3" aria-hidden />
            {meta.label}
          </span>
        </div>

        {activity.description && <p className="mt-1.5 text-fg-muted">{activity.description}</p>}
        {activity.tips && (
          <p className="mt-2 flex gap-1.5 text-sm text-fg-muted">
            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
            {activity.tips}
          </p>
        )}

        {(activity.costEstimate || place) && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fg-muted">
            {activity.costEstimate && (
              <span className="flex items-center gap-1">
                <Wallet className="size-3.5" aria-hidden />
                {activity.costEstimate}
              </span>
            )}
            {place?.rating != null && (
              <span className="flex items-center gap-1 tabular-nums">
                <Star className="size-3.5 fill-current text-warning" aria-hidden />
                {place.rating.toFixed(1)}
              </span>
            )}
            {place?.googleMapsUri && (
              <a
                href={place.googleMapsUri}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="link flex items-center gap-1 text-xs"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                {place.name}
              </a>
            )}
            {place && place.openingHours.length > 0 && (
              <details className="w-full" onClick={(e) => e.stopPropagation()}>
                <summary className="link-muted flex w-fit cursor-pointer list-none items-center gap-1">
                  <Clock className="size-3.5" aria-hidden /> Opening hours
                </summary>
                <ul className="panel-muted mt-2 space-y-0.5 px-3 py-2">
                  {place.openingHours.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>

      {place?.photoName && (
        <img
          src={`/api/places/photo?name=${encodeURIComponent(place.photoName)}&w=320`}
          alt=""
          loading="lazy"
          className="hidden size-20 shrink-0 rounded-md bg-surface-muted object-cover sm:block"
        />
      )}
    </li>
  );
}
