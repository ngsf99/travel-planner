import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/**
 * How many calls the app made to Google and the AI providers, per day; the meter adds up the
 * month. Counting only: nothing is blocked. `day` is the date in Pacific time, which Google's
 * quotas and allowances use. `scope` is "" for counts shared by everyone and a user id for one
 * person's counts (plans, chat edits). See src/lib/usage/track.ts.
 */
export const apiUsage = pgTable(
  "api_usage",
  {
    day: text("day").notNull(),
    key: text("key").notNull(),
    scope: text("scope").notNull().default(""),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.key, t.scope] })],
);
