import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type { TravelerProfile } from "@/lib/trips/types";

import { user } from "./auth";

export const travelerProfiles = pgTable("traveler_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  preferences: jsonb("preferences").$type<TravelerProfile>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
