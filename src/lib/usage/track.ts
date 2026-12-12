import "server-only";

import { and, inArray, like, sql } from "drizzle-orm";

import { db } from "@/db";
import { apiUsage } from "@/db/schema";
import { todayIn } from "@/lib/calendar/ics";
import { addDays, tripLength } from "@/lib/dates";

import { PERSONAL_USAGE_KEYS, SHARED_USAGE_KEYS, type SharedUsageKey, type UsageKey, type UsageReport } from "./types";

/** Google's quotas and free monthly allowances run on Pacific time. */
const USAGE_ZONE = "America/Los_Angeles";

/**
 * Each free monthly allowance: Google Maps Platform gives 1,000 a month for Text Search, Place
 * Details and Photos at the tiers this app uses, and 10,000 for Compute Routes Essentials.
 * Gemini's free tier is a daily request quota per project (set GEMINI_DAILY_REQUESTS to the
 * number AI Studio shows for your key), counted here as that much for every day of the month.
 */
function allowances(daysInMonth: number): Record<SharedUsageKey, number> {
  return {
    "places.search": 1000,
    "places.details": 1000,
    "places.photo": 1000,
    routes: 10_000,
    "ai.gemini": (Number(process.env.GEMINI_DAILY_REQUESTS) || 1000) * daysInMonth,
  };
}

export function usageDay(now = new Date()): string {
  return todayIn(USAGE_ZONE, now);
}

/**
 * Counts calls to a paid or rate-limited service. Never throws and never blocks anything: a
 * failed write only loses a count. Pass `userId` for one person's own counts.
 */
export async function recordUsage(key: UsageKey, options: { userId?: string; count?: number } = {}): Promise<void> {
  const count = options.count ?? 1;
  if (count <= 0) return;
  try {
    await db
      .insert(apiUsage)
      .values({ day: usageDay(), key, scope: options.userId ?? "", count })
      .onConflictDoUpdate({
        target: [apiUsage.day, apiUsage.key, apiUsage.scope],
        set: { count: sql`${apiUsage.count} + ${count}` },
      });
  } catch (error) {
    console.warn(`[usage] couldn't count ${key}`, error);
  }
}

/** This month's counts for the usage meter: everyone's shared calls, and this person's own. */
export async function usageReport(userId: string, now = new Date()): Promise<UsageReport> {
  const month = usageDay(now).slice(0, 7);
  const rows = await db
    .select({ key: apiUsage.key, scope: apiUsage.scope, count: sql<number>`sum(${apiUsage.count})::int` })
    .from(apiUsage)
    .where(and(like(apiUsage.day, `${month}-%`), inArray(apiUsage.scope, ["", userId])))
    .groupBy(apiUsage.key, apiUsage.scope);

  const shared = new Map(rows.filter((r) => r.scope === "").map((r) => [r.key, r.count]));
  const mine = new Map(rows.filter((r) => r.scope === userId).map((r) => [r.key, r.count]));
  const resetsOn = nextMonth(month);
  const limits = allowances(tripLength(`${month}-01`, addDays(resetsOn, -1)));

  return {
    resetsOn,
    shared: SHARED_USAGE_KEYS.map((key) => ({ key, used: shared.get(key) ?? 0, allowance: limits[key] })),
    mine: Object.fromEntries(PERSONAL_USAGE_KEYS.map((key) => [key, mine.get(key) ?? 0])) as UsageReport["mine"],
  };
}

/** "2026-12" → "2027-01-01". */
function nextMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
}
