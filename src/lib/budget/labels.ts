// Names the budget gives things, in the page's language. Trip-cost estimates and default traveler
// names are saved in English (the AI and the CSV read them), so they're translated when the
// budget is worked out for a page. Plain module: server and client can both use it.

import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import type { ExtraEstimate } from "@/lib/trips/types";

/** The language to label things in. Leave it out for English, as prompts need. */
export type BudgetWords = { t: Dictionary; locale: Locale };

/** An estimated trip cost's name. Only "getting there" is written by the AI; the rest are fixed. */
export function estimateLabel(estimate: Pick<ExtraEstimate, "id" | "label">, words?: BudgetWords): string {
  if (!words) return estimate.label;
  const c = words.t.trip.budget.costs;
  switch (estimate.id) {
    case "getting_there":
      return estimate.label === "Getting there and back" ? c.gettingThere : estimate.label;
    case "stay": {
      const nights = Number(/(\d+) nights?/.exec(estimate.label)?.[1]);
      return nights > 0 ? plural(words.locale, c.stay, nights) : estimate.label;
    }
    case "tourist_tax":
      return c.touristTax;
    case "transfers":
      return estimate.label.startsWith("Airport") ? c.airportTransfers : c.transfers;
    case "getting_around":
      return c.gettingAround;
    case "meals":
      return c.meals;
    case "tips":
      return c.tips;
    case "entry":
      return c.entry;
    case "insurance":
      return c.insurance;
    case "data":
      return c.data;
  }
}

/** Names for travelers who haven't been named: "You", "Traveller 2", "Child 1 (8)". */
export function defaultName(kind: "adult" | "child", index: number, words?: BudgetWords, age = 0): string {
  const w = words?.t.trip.budget.travelers;
  if (kind === "child") return w ? fmt(w.child, { n: index + 1, age }) : `Child ${index + 1} (${age})`;
  if (index === 0) return w?.you ?? "You";
  return w ? fmt(w.traveller, { n: index + 1 }) : `Traveller ${index + 1}`;
}
