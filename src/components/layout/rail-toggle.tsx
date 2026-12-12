"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useT } from "@/i18n/client";
import { RAIL_KEY } from "@/lib/rail";

const listeners = new Set<() => void>();

function readCollapsed() {
  return document.documentElement.dataset.rail === "collapsed";
}

function applyCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.rail = "collapsed";
  else delete document.documentElement.dataset.rail;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Another tab collapsed or opened the rail: follow it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === RAIL_KEY) applyCollapsed(event.newValue === "collapsed");
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Shrinks the side rail to icons and back, and remembers it on this device. Everything that
 * changes with it is CSS (the `rail-mini:` variant and `--sidebar-w`), so nothing re-renders.
 */
export function RailToggle() {
  const { t } = useT();
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? t.shell.openRail : t.shell.collapseRail;

  const toggle = () => {
    applyCollapsed(!collapsed);
    try {
      if (collapsed) localStorage.removeItem(RAIL_KEY);
      else localStorage.setItem(RAIL_KEY, "collapsed");
    } catch {
      // Private mode or storage off: the rail still changes for this visit.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className="btn btn-ghost btn-icon btn-sm"
      title={label}
      aria-expanded={!collapsed}
      aria-controls="app-rail"
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}
