import "server-only";

import { isCurrency } from "@/lib/trips/types";

// Exchange rates from Frankfurter (European Central Bank reference rates, updated each working day).
// Free and needs no key. Kept in memory for a few hours per server process.
const RATES_URL = "https://api.frankfurter.dev/v1/latest";
const TTL_MS = 6 * 60 * 60 * 1000;

export type Rates = { date: string; rates: Record<string, number> };
const cache = new Map<string, { at: number; value: Rates }>();

/** Units of each currency per 1 unit of `base` (base itself is 1), or null if unavailable. */
export async function ratesFrom(base: string): Promise<Rates | null> {
  if (!isCurrency(base)) return null;
  const hit = cache.get(base);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  try {
    const response = await fetch(`${RATES_URL}?base=${base}`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error(`Frankfurter ${response.status}`);
    const data = (await response.json()) as { date?: string; rates?: Record<string, number> };
    const value: Rates = { date: data.date ?? "", rates: { ...data.rates, [base]: 1 } };
    cache.set(base, { at: Date.now(), value });
    return value;
  } catch (error) {
    console.warn("[rates]", error);
    // A stale rate beats none for a rough budget.
    return hit?.value ?? null;
  }
}
