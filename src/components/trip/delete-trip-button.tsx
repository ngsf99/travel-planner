"use client";

import { Trash2 } from "lucide-react";

import { useT } from "@/i18n/client";
import { deleteTrip } from "@/lib/trips/actions";

export function DeleteTripButton({ tripId }: { tripId: string }) {
  const { t } = useT();
  const h = t.trip.header;
  return (
    <form
      action={deleteTrip.bind(null, tripId)}
      onSubmit={(event) => {
        if (!window.confirm(h.deleteConfirm)) event.preventDefault();
      }}
    >
      <button type="submit" className="btn btn-ghost btn-icon hover:text-danger" title={h.deleteTrip}>
        <Trash2 className="size-4" aria-hidden />
        <span className="sr-only">{h.deleteTrip}</span>
      </button>
    </form>
  );
}
