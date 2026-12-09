"use client";

import { LayoutGrid, List } from "lucide-react";
import { useSyncExternalStore } from "react";

import { TRIPS_VIEW_KEY } from "@/lib/trips-view";

type View = "cards" | "list";

const listeners = new Set<() => void>();

function readView(): View {
  return document.documentElement.dataset.tripsView === "list" ? "list" : "cards";
}

function applyView(view: View) {
  if (view === "list") document.documentElement.dataset.tripsView = "list";
  else delete document.documentElement.dataset.tripsView;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === TRIPS_VIEW_KEY) applyView(event.newValue === "list" ? "list" : "cards");
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const OPTIONS = [
  { view: "cards", label: "Cards", icon: LayoutGrid },
  { view: "list", label: "List", icon: List },
] as const;

/** Cards or list for the trips page, remembered on this device. */
export function TripsViewToggle() {
  const current = useSyncExternalStore(subscribe, readView, () => "cards" as View);

  const choose = (view: View) => {
    applyView(view);
    try {
      if (view === "list") localStorage.setItem(TRIPS_VIEW_KEY, "list");
      else localStorage.removeItem(TRIPS_VIEW_KEY);
    } catch {
      // Private mode or storage off: the layout still changes for this visit.
    }
  };

  return (
    <div role="radiogroup" aria-label="Show trips as" className="segmented">
      {OPTIONS.map(({ view, label, icon: Icon }) => (
        <button
          key={view}
          type="button"
          role="radio"
          aria-checked={current === view}
          title={`Show as ${label.toLowerCase()}`}
          onClick={() => choose(view)}
          className="segmented-item flex-row items-center gap-1.5 rounded-full px-3 py-2"
        >
          <Icon className="size-4" aria-hidden />
          <span className="max-sm:sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
