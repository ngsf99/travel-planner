import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import {
  ACTIVITY_CATEGORIES,
  TRIP_STATUSES,
  type ItinerarySnapshot,
  type TripBookAhead,
  type TripBrief,
  type TripExtras,
  type TripWeather,
} from "@/lib/trips/types";

import { LOCALES } from "@/i18n/config";

import { user } from "./auth";
import { places } from "./places";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    destination: text("destination").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    travelers: integer("travelers").notNull().default(1),
    // Ages of the children among the travelers (counted in travelers), for child prices.
    childAges: integer("child_ages").array().notNull().default(sql`'{}'::integer[]`),
    // Names of the adults, in order (person ids p0, p1...); empty entries use a default name.
    travelerNames: text("traveler_names").array().notNull().default(sql`'{}'::text[]`),
    budget: text("budget"),
    // The language the trip was planned in: the AI writes its text (stops, notes, advice) in it.
    language: text("language", { enum: LOCALES }).notNull().default("en"),
    brief: jsonb("brief").$type<TripBrief>().notNull(),
    summary: text("summary"),
    status: text("status", { enum: TRIP_STATUSES }).notNull().default("draft"),
    statusMessage: text("status_message"),
    // Destination center from Places, used to bias place searches and center the map.
    centerLat: doublePrecision("center_lat"),
    centerLng: doublePrecision("center_lng"),
    // The traveler's budget for the whole trip (optional).
    budgetAmount: doublePrecision("budget_amount"),
    budgetCurrency: text("budget_currency"),
    // Costs outside the stops (flights, stay, meals...): Claude's estimates, the traveler's own numbers, a buffer.
    extraCosts: jsonb("extra_costs").$type<TripExtras>(),
    // What should be booked before the trip (Claude's list) and what the traveler dismissed.
    bookAhead: jsonb("book_ahead").$type<TripBookAhead>(),
    // Typical temperatures and clothing advice, worked out the first time the planned trip is opened.
    weather: jsonb("weather").$type<TripWeather>(),
    // Secret for the read-only share link (/share/<token>). Null when the trip isn't shared.
    shareToken: text("share_token").unique("trips_share_token_unique"),
    // The trip's own calendar in the owner's Google Calendar, and when it was last brought up to date.
    googleCalendarId: text("google_calendar_id"),
    googleSyncedAt: timestamp("google_synced_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("trips_user_idx").on(t.userId, t.startDate)],
);

export const tripDays = pgTable(
  "trip_days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    dayNumber: integer("day_number").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
  },
  (t) => [unique("trip_days_trip_day_unique").on(t.tripId, t.dayNumber)],
);

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    dayId: uuid("day_id")
      .notNull()
      .references(() => tripDays.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    startTime: text("start_time"), // "HH:MM", local to the destination
    endTime: text("end_time"),
    title: text("title").notNull(),
    category: text("category", { enum: ACTIVITY_CATEGORIES }).notNull().default("other"),
    description: text("description"),
    tips: text("tips"),
    costEstimate: text("cost_estimate"),
    placeQuery: text("place_query"),
    placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
    // Reserved for Google Calendar sync (post-v1).
    calendarEventId: text("calendar_event_id"),
  },
  (t) => [index("activities_day_idx").on(t.dayId, t.position), index("activities_trip_idx").on(t.tripId)],
);

/** Full itinerary snapshots taken before each change, so a change can be undone. */
export const tripVersions = pgTable(
  "trip_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").$type<ItinerarySnapshot>().notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trip_versions_trip_idx").on(t.tripId, t.createdAt)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    // For assistant messages that changed the itinerary: the snapshot taken before the change.
    versionId: uuid("version_id").references(() => tripVersions.id, { onDelete: "set null" }),
    changeCount: integer("change_count").notNull().default(0),
    undone: boolean("undone").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chat_messages_trip_idx").on(t.tripId, t.createdAt)],
);
