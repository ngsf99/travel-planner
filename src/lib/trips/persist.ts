import "server-only";

import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { randomUUID } from "node:crypto";

import { db } from "@/db";
import { activities, tripDays, trips, tripVersions } from "@/db/schema";

import type { ItinerarySnapshot } from "./types";

type TripUpdate = Partial<Omit<typeof trips.$inferInsert, "id" | "userId">>;

/**
 * Replaces a trip's days and activities with the snapshot in one transaction.
 * Activity ids are kept, so links like calendarEventId survive edits and undo.
 */
export async function saveSnapshot(tripId: string, snapshot: ItinerarySnapshot, tripUpdate: TripUpdate = {}) {
  const dayRows = snapshot.days.map((day) => ({
    id: randomUUID(),
    tripId,
    dayNumber: day.dayNumber,
    date: day.date,
    title: day.title,
    summary: day.summary,
  }));
  const activityRows = snapshot.days.flatMap((day, dayIndex) =>
    day.activities.map((a, position) => ({
      id: a.id,
      tripId,
      dayId: dayRows[dayIndex].id,
      position,
      startTime: a.startTime,
      endTime: a.endTime,
      title: a.title,
      category: a.category,
      description: a.description,
      tips: a.tips,
      costEstimate: a.costEstimate,
      placeQuery: a.placeQuery,
      placeId: a.placeId,
      calendarEventId: a.calendarEventId,
    })),
  );

  const queries: BatchItem<"pg">[] = [
    db.delete(activities).where(eq(activities.tripId, tripId)),
    db.delete(tripDays).where(eq(tripDays.tripId, tripId)),
  ];
  if (dayRows.length) queries.push(db.insert(tripDays).values(dayRows));
  if (activityRows.length) queries.push(db.insert(activities).values(activityRows));
  queries.push(
    db
      .update(trips)
      .set({ summary: snapshot.summary, ...tripUpdate })
      .where(eq(trips.id, tripId)),
  );

  await db.batch(queries as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
}

export async function recordVersion(tripId: string, snapshot: ItinerarySnapshot, reason: string): Promise<string> {
  const [row] = await db
    .insert(tripVersions)
    .values({ tripId, snapshot, reason: reason.slice(0, 200) })
    .returning({ id: tripVersions.id });
  return row.id;
}
