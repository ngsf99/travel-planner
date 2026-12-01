import {
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import {
  COST_UNITS,
  EXPENSE_CATEGORIES,
  PAID_STATUSES,
  PAY_AT,
  PAY_METHODS,
  type ParsedCost,
} from "@/lib/trips/types";

import { trips } from "./trips";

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

/**
 * What the traveler actually booked: one row per stop ("stop:<activity id>") or trip cost
 * ("cost:<line id>"), with the real price, how much is paid, and when and how the rest is due.
 */
export const tripBookings = pgTable(
  "trip_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    // The item's name when booked, so a booking for a stop later removed from the plan still reads well.
    label: text("label").notNull(),
    amount: doublePrecision("amount").notNull(),
    currency: text("currency").notNull(),
    per: text("per", { enum: ["person", "group"] }).notNull(),
    unit: text("unit", { enum: COST_UNITS }).notNull().default("trip"),
    paidStatus: text("paid_status", { enum: PAID_STATUSES }).notNull().default("none"),
    // For a part payment: how much of the whole booking is paid, in its currency.
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    dueDate: date("due_date", { mode: "string" }),
    payAt: text("pay_at", { enum: PAY_AT }),
    method: text("method", { enum: PAY_METHODS }),
    // Person id (p0, p1...) of who paid what's paid so far; null means the trip owner.
    paidBy: text("paid_by"),
    confirmation: text("confirmation"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [unique("trip_bookings_item_unique").on(t.tripId, t.itemKey)],
);

/**
 * Money actually spent on the trip, logged by the traveler, and settlements between travelers.
 * shares weighs who each expense is for (equal weights split evenly); a settlement is paid_by
 * paying the one person in shares.
 */
export const tripExpenses = pgTable(
  "trip_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["expense", "settlement"] }).notNull().default("expense"),
    // Day of the trip it was spent on; null for before the trip.
    dayNumber: integer("day_number"),
    label: text("label").notNull(),
    category: text("category", { enum: EXPENSE_CATEGORIES }).notNull().default("other"),
    amount: doublePrecision("amount").notNull(),
    currency: text("currency").notNull(),
    // The stop it was spent at, if any. No foreign key: stops are replaced as the plan changes.
    activityId: uuid("activity_id"),
    paidBy: text("paid_by").notNull(),
    shares: jsonb("shares").$type<Record<string, number>>().notNull(),
    method: text("method", { enum: PAY_METHODS }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("trip_expenses_trip_idx").on(t.tripId, t.dayNumber)],
);
