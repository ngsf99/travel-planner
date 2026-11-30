import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { costParses } from "@/db/schema";
import { parseCosts } from "@/lib/ai/costs";
import type { CostParseOutput } from "@/lib/ai/schemas";
import type { ItinerarySnapshot, ParsedCost } from "@/lib/trips/types";

/** Cost texts per Claude call. */
const BATCH = 80;

/** The distinct cost texts in an itinerary ("¥800-1,500 pp", "Free", ...). */
export function costTexts(snapshot: ItinerarySnapshot): string[] {
  const texts = snapshot.days.flatMap((day) => day.activities.map((a) => a.costEstimate?.trim() ?? ""));
  return [...new Set(texts.filter(Boolean))];
}

/** Already-read costs from the cache (no Claude call), and which texts still need reading. */
export async function cachedCosts(
  destination: string,
  texts: string[],
): Promise<{ parsed: Map<string, ParsedCost>; missing: string[] }> {
  if (texts.length === 0) return { parsed: new Map(), missing: [] };
  const rows = await db
    .select({ text: costParses.text, parsed: costParses.parsed })
    .from(costParses)
    .where(and(eq(costParses.destination, destination), inArray(costParses.text, texts)));
  const parsed = new Map(rows.map((row) => [row.text, row.parsed]));
  return { parsed, missing: texts.filter((text) => !parsed.has(text)) };
}

/** Reads every cost text the cache is missing with Claude and saves the results. */
export async function fillMissingCosts(destination: string, texts: string[]): Promise<void> {
  const { missing } = await cachedCosts(destination, texts);
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH).map((text, j) => ({ id: `c${j + 1}`, text }));
    const { costs } = await parseCosts(destination, batch);
    const byId = new Map(costs.map((cost) => [cost.id, cost]));
    await db
      .insert(costParses)
      .values(batch.map(({ id, text }) => ({ destination, text, parsed: tidy(byId.get(id)) })))
      .onConflictDoNothing();
  }
}

/** Drops anything that isn't a sane amount in a 3-letter currency. A skipped id reads as "no amount". */
function tidy(cost: CostParseOutput["costs"][number] | undefined): ParsedCost {
  if (!cost) return { free: false, parts: [] };
  const parts = cost.parts.flatMap((part) => {
    const min = Math.min(part.min, part.max);
    const max = Math.max(part.min, part.max);
    const currency = part.currency.trim().toUpperCase();
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || !/^[A-Z]{3}$/.test(currency)) return [];
    return [{ min, max, currency, per: part.per }];
  });
  return { free: cost.free && parts.length === 0, parts };
}
