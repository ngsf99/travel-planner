import { jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { LOCALES } from "@/i18n/config";
import type { PlaceVideo } from "@/lib/trips/types";

import { places } from "./places";

/**
 * YouTube search results per place and language (up to 2 short videos; an empty list means
 * "searched, nothing found"). Shared by every trip, so each place costs one search. YouTube's
 * terms allow keeping API data for 30 days, so rows are refreshed after VIDEO_TTL_DAYS
 * (src/lib/videos/youtube.ts).
 */
export const placeVideos = pgTable(
  "place_videos",
  {
    placeId: text("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    language: text("language", { enum: LOCALES }).notNull(),
    videos: jsonb("videos").$type<PlaceVideo[]>().notNull().default([]),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.placeId, t.language] })],
);
