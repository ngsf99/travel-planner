"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useLocalePath, useT } from "@/i18n/client";
import { stripLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { markFinishing, systemNotify, toast, WATCH_TRIP_EVENT, type WatchTripDetail } from "@/lib/notify";
import type { TripLink } from "@/lib/trips/queries";

import { refreshUsage } from "./usage-meter";

/** How often to ask whether a trip being planned is done. */
const POLL_MS = 5000;

type Watched = Record<string, string>;

/**
 * Says when a trip finishes planning, on whatever page the traveler is on: a toast, a system
 * notification while the tab is in the background, and a refresh so the rail and the page show
 * it. Planning runs on the server, so it finishes even when its page was left. Mounted once in
 * the app layout with the trips already being planned; the generate panel adds new ones.
 */
export function TripWatcher({ trips }: { trips: TripLink[] }) {
  const { t } = useT();
  const toPath = useLocalePath();
  const router = useRouter();
  const [watched, setWatched] = useState<Watched>(() =>
    Object.fromEntries(trips.filter((trip) => trip.status === "generating").map((trip) => [trip.id, nameOf(trip)])),
  );
  const latest = useRef({ t, toPath, router });

  useEffect(() => {
    latest.current = { t, toPath, router };
  });

  useEffect(() => {
    function onWatch(event: Event) {
      const { id, name } = (event as CustomEvent<WatchTripDetail>).detail;
      setWatched((current) => (current[id] ? current : { ...current, [id]: name }));
    }
    window.addEventListener(WATCH_TRIP_EVENT, onWatch);
    return () => window.removeEventListener(WATCH_TRIP_EVENT, onWatch);
  }, []);

  const ids = Object.keys(watched).sort().join(",");

  useEffect(() => {
    if (!ids) return;
    let stopped = false;

    async function check() {
      let rows: TripLink[];
      try {
        const response = await fetch(`/api/trips/status?ids=${ids}`, { cache: "no-store" });
        if (!response.ok) return;
        rows = ((await response.json()) as { trips: TripLink[] }).trips;
      } catch {
        return; // offline for a moment: ask again next time
      }
      if (stopped) return;

      const finished = rows.filter((row) => row.status === "ready" || row.status === "failed");
      const gone = ids.split(",").filter((id) => !rows.some((row) => row.id === id));
      if (finished.length === 0 && gone.length === 0) return;

      const { t, toPath, router } = latest.current;
      const n = t.notify;
      for (const row of finished) {
        const name = nameOf(row);
        const path = `/trips/${row.id}`;
        const onIt = stripLocale(window.location.pathname).path === path;
        const ready = row.status === "ready";
        if (ready) markFinishing(row.id);
        const title = fmt(ready ? n.planReady : n.planFailed, { name });
        const body = ready ? n.planReadyBody : n.planFailedBody;
        // On the trip's own page the plan appears in place; elsewhere a toast says so.
        if (!onIt) toast({ title, body, tone: ready ? "success" : "danger", href: path, action: n.open });
        systemNotify(title, body, toPath(path), `trip-${row.id}`);
      }
      setWatched((current) => {
        const next = { ...current };
        for (const id of [...finished.map((row) => row.id), ...gone]) delete next[id];
        return next;
      });
      router.refresh();
      void refreshUsage();
    }

    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ids]);

  return null;
}

function nameOf(trip: Pick<TripLink, "title" | "destination">) {
  return trip.title || trip.destination;
}
