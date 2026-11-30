import { integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { type TransitStep, TRAVEL_MODES } from "@/lib/trips/types";

import { places } from "./places";

/**
 * Cache of Routes API results between two places, per travel mode. Shared by every trip, so a
 * chat edit only fetches the legs it changed. A row with a null duration means "no route".
 * Refreshed after ROUTE_TTL_DAYS (src/lib/routes/legs.ts).
 */
export const travelLegs = pgTable(
  "travel_legs",
  {
    fromPlaceId: text("from_place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    toPlaceId: text("to_place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: TRAVEL_MODES }).notNull(),
    durationSeconds: integer("duration_seconds"),
    distanceMeters: integer("distance_meters"),
    polyline: text("polyline"),
    // Public transport only: walk / ride steps, like Google Maps lists them.
    steps: jsonb("steps").$type<TransitStep[]>(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.fromPlaceId, t.toPlaceId, t.mode] })],
);
