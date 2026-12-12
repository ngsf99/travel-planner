"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";

/** Longer than this and the summary won't fit on its one line. */
const LONG = 60;

/** The plan's summary under the title: one line, with the rest one click away. */
export function TripSummary({ text }: { text: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;

  return (
    <p className={`mt-0.5 text-sm text-fg-muted ${open ? "" : "flex items-baseline gap-2"}`}>
      <span className={open ? undefined : "min-w-0 flex-1 truncate"}>{text}</span>
      {long && (
        <>
          {" "}
          <button type="button" className="link shrink-0" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t.trip.header.less : t.trip.header.more}
          </button>
        </>
      )}
    </p>
  );
}
