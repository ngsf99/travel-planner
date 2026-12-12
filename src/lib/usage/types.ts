// Client-safe shapes for the usage meter (GET /api/usage).

/** Calls shared by everyone using the app, compared against a free daily allowance. */
export const SHARED_USAGE_KEYS = ["places.search", "places.details", "places.photo", "routes", "ai.gemini"] as const;
export type SharedUsageKey = (typeof SHARED_USAGE_KEYS)[number];

/** One person's own counts. */
export const PERSONAL_USAGE_KEYS = ["plan", "edit"] as const;
export type PersonalUsageKey = (typeof PERSONAL_USAGE_KEYS)[number];

export type UsageKey = SharedUsageKey | PersonalUsageKey | "ai.claude";

export type UsageMeter = { key: SharedUsageKey; used: number; allowance: number };

export type UsageReport = {
  /** The day the month's counts start again (the 1st, Pacific time), "2027-01-01". */
  resetsOn: string;
  shared: UsageMeter[];
  mine: Record<PersonalUsageKey, number>;
};

/** Share of the free allowance left, 0-100, for the most used meter. */
export function lowestLeft(report: UsageReport): number {
  const lefts = report.shared.map((m) => (m.allowance > 0 ? Math.max(0, 1 - m.used / m.allowance) : 1));
  return Math.round(Math.min(1, ...lefts) * 100);
}
