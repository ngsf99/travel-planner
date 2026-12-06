"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * "Subscribe instead": a webcal:// link to the shared calendar, which opens the calendar app's
 * subscribe dialog, so the calendar follows changes to the plan. Hidden until the address is known.
 */
export function CalendarSubscribe({ path }: { path: string }) {
  const host = useSyncExternalStore(noSubscribe, () => window.location.host, () => "");
  if (!host) return null;
  return (
    <a
      href={`webcal://${host}${path}`}
      className="link text-sm"
      title="Keeps your calendar in step when the plan changes. In Google Calendar: Other calendars › From URL, and paste the calendar link."
    >
      Subscribe instead
    </a>
  );
}
