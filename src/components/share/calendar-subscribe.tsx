"use client";

import { useSyncExternalStore } from "react";

import { useT } from "@/i18n/client";

const noSubscribe = () => () => {};

/**
 * "Subscribe instead": a webcal:// link to the shared calendar, which opens the calendar app's
 * subscribe dialog, so the calendar follows changes to the plan. Hidden until the address is known.
 */
export function CalendarSubscribe({ path }: { path: string }) {
  const { t } = useT();
  const host = useSyncExternalStore(noSubscribe, () => window.location.host, () => "");
  if (!host) return null;
  return (
    <a
      href={`webcal://${host}${path}`}
      className="link text-sm"
      title={t.trip.shared.subscribeTitle}
    >
      {t.trip.shared.subscribe}
    </a>
  );
}
