"use client";

import { Trash2 } from "lucide-react";

import { deleteTrip } from "@/lib/trips/actions";

export function DeleteTripButton({ tripId }: { tripId: string }) {
  return (
    <form
      action={deleteTrip.bind(null, tripId)}
      onSubmit={(event) => {
        if (!window.confirm("Delete this trip and its chat history? This can't be undone.")) event.preventDefault();
      }}
    >
      <button type="submit" className="btn btn-ghost btn-icon hover:text-danger" title="Delete trip">
        <Trash2 className="size-4" aria-hidden />
        <span className="sr-only">Delete trip</span>
      </button>
    </form>
  );
}
