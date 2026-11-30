"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import type { TripMeta } from "@/lib/trips/types";

/**
 * When the page arrives with something missing from a cache (travel legs, cost readings), run the
 * server action that fills it once in the background, then refresh to show the result.
 * Returns "loading", an error message, or null.
 */
export function useBackgroundFill(
  trip: TripMeta,
  missing: number,
  fill: (tripId: string) => Promise<{ error?: string }>,
  offlineMessage: string,
): string | null {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const attempted = useRef<string | null>(null);

  // A new key after each edit (updatedAt) or each partial fill (missing), so it never loops on a failure.
  const key = `${trip.updatedAt}:${missing}`;
  const active = trip.status === "ready" && missing > 0 && settled?.key !== key;

  useEffect(() => {
    if (!active || attempted.current === key) return;
    attempted.current = key;
    void fill(trip.id)
      .catch(() => ({ error: offlineMessage }))
      .then((result) => {
        startRefresh(() => {
          router.refresh();
          setSettled({ key, error: result.error ?? null });
        });
      });
  }, [active, key, trip.id, router, fill, offlineMessage]);

  if (active) return "loading";
  return settled?.key === key ? settled.error : null;
}
