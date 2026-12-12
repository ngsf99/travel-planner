"use client";

import { CornerDownLeft, LayoutGrid, MapPin, Plus, Search, UserRound, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useLocalePath, useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { QUICK_SWITCH_EVENT } from "@/lib/rail";
import type { TripLink } from "@/lib/trips/queries";

type Item = { id: string; href: string; label: string; hint?: string; icon: LucideIcon; group: "trips" | "pages" };

/** Lower case without accents, so "sao" finds "São Paulo". */
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/**
 * Jump to a trip or a page by typing part of its name. Opens with ⌘K / Ctrl K or the rail's
 * "Search trips" row; arrow keys and Enter pick. Searches every trip, not just the few the
 * rail lists.
 */
export function QuickSwitch({ trips }: { trips: TripLink[] }) {
  const router = useRouter();
  const { t } = useT();
  const href = useLocalePath();
  const status = t.shell.tripStatus as Partial<Record<TripLink["status"], string>>;
  const pages: Item[] = [
    { id: "new", href: "/trips/new", label: t.common.newTrip, icon: Plus, group: "pages" },
    { id: "all", href: "/trips", label: t.common.allTrips, icon: LayoutGrid, group: "pages" },
    { id: "profile", href: "/profile", label: t.common.profile, icon: UserRound, group: "pages" },
  ];
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const open = () => {
      const el = dialog.current;
      if (!el || el.open) return;
      setQuery("");
      setActive(0);
      el.showModal();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else open();
    };
    window.addEventListener(QUICK_SWITCH_EVENT, open);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(QUICK_SWITCH_EVENT, open);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const needle = fold(query.trim());
  const items: Item[] = [
    ...trips.map((trip): Item => {
      const label = trip.title || trip.destination;
      const place = trip.title && trip.destination !== trip.title ? trip.destination : undefined;
      return {
        id: trip.id,
        href: `/trips/${trip.id}`,
        label,
        hint: [place, status[trip.status]].filter(Boolean).join(" · ") || undefined,
        icon: MapPin,
        group: "trips",
      };
    }),
    ...pages,
  ].filter((item) => !needle || fold(`${item.label} ${item.hint ?? ""}`).includes(needle));
  const current = Math.min(active, items.length - 1);

  useEffect(() => {
    document.getElementById(`quick-${items[current]?.id}`)?.scrollIntoView({ block: "nearest" });
    // Only when the highlighted row changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, needle]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    dialog.current?.close();
    router.push(href(item.href));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(items[current]);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t.common.searchTrips}
      className="mx-auto mt-[12vh] mb-auto w-[min(34rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-2xl bg-surface p-0 text-fg shadow-lg backdrop:bg-(--scrim) print:hidden"
      onClick={(event) => {
        // The dialog element itself is the backdrop; its content sits in the div below.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="flex max-h-[min(28rem,70vh)] flex-col">
        <label className="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-2">
          <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
          <span className="sr-only">{t.common.searchTrips}</span>
          <input
            type="text"
            role="combobox"
            aria-expanded
            aria-controls="quick-results"
            aria-activedescendant={items[current] ? `quick-${items[current].id}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            placeholder={t.quickSwitch.placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-9 min-w-0 flex-1 bg-transparent text-md outline-none placeholder:text-fg-subtle"
          />
          <kbd className="shrink-0 rounded-sm bg-surface-muted px-1.5 py-0.5 font-sans text-xs font-medium text-fg-subtle">
            Esc
          </kbd>
        </label>

        <div id="quick-results" role="listbox" aria-label={t.quickSwitch.results} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {items.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-fg-muted">{fmt(t.quickSwitch.noMatch, { query: query.trim() })}</p>
          )}
          {items.map((item, index) => (
            <div key={item.id}>
              {item.group !== items[index - 1]?.group && (
                <p className="nav-label mt-1">{item.group === "trips" ? t.quickSwitch.groupTrips : t.quickSwitch.groupPages}</p>
              )}
              <button
                type="button"
                id={`quick-${item.id}`}
                role="option"
                aria-selected={index === current}
                tabIndex={-1}
                onClick={() => go(item)}
                onMouseMove={() => setActive(index)}
                className="flex h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm font-medium text-fg-muted aria-selected:bg-surface-muted aria-selected:text-fg"
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{item.label}</span>
                {item.hint && <span className="min-w-0 flex-1 truncate text-xs font-normal text-fg-subtle max-sm:hidden">{item.hint}</span>}
                {index === current && <CornerDownLeft className="ml-auto size-3.5 shrink-0 text-fg-subtle" aria-hidden />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </dialog>
  );
}
