import { jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import type { ParsedCost } from "@/lib/trips/types";

/**
 * Stops' cost texts ("¥800-1,500 pp", "€30 for 2 people") read into numbers by Claude, so each
 * text is only read once. Keyed by destination too, since "¥" means JPY in Japan but CNY in China.
 */
export const costParses = pgTable(
  "cost_parses",
  {
    destination: text("destination").notNull(),
    text: text("text").notNull(),
    parsed: jsonb("parsed").$type<ParsedCost>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.destination, t.text] })],
);
