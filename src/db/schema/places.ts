import { doublePrecision, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type { OpeningPeriod } from "@/lib/trips/types";

/**
 * Cache of Google Places results, keyed by Google place ID.
 * Google's terms let you keep the place ID indefinitely; other fields should be
 * refreshed periodically (see PLACE_TTL_DAYS in src/lib/places/google.ts).
 */
export const places = pgTable("places", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  photoName: text("photo_name"),
  googleMapsUri: text("google_maps_uri"),
  rating: doublePrecision("rating"),
  openingHours: jsonb("opening_hours").$type<string[]>().notNull().default([]),
  /** Regular hours as numbers for checking the plan. Null for rows cached before this was kept. */
  openingPeriods: jsonb("opening_periods").$type<OpeningPeriod[]>(),
  /** IANA time zone, e.g. "Asia/Tokyo", for calendar exports. Null for rows cached before it was kept. */
  timeZone: text("time_zone"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});
