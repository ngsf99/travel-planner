// Pure itinerary transforms: turning Claude's output into snapshots and applying edit
// operations. No I/O here, so it runs anywhere and is easy to test.
import type { ActivityOutput, EditOperation, ItineraryOutput } from "@/lib/ai/schemas";
import { addDays, normalizeTime } from "@/lib/dates";

import type { ItinerarySnapshot, SnapshotActivity, SnapshotDay } from "./types";

const blankToNull = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export function activityFromOutput(output: ActivityOutput, id: string): SnapshotActivity {
  return {
    id,
    startTime: normalizeTime(output.start_time),
    endTime: normalizeTime(output.end_time),
    title: output.title.trim() || "Untitled stop",
    category: output.category,
    description: blankToNull(output.description),
    tips: blankToNull(output.tips),
    costEstimate: blankToNull(output.cost_estimate),
    placeQuery: blankToNull(output.place_query),
    placeId: null,
    calendarEventId: null,
  };
}

/** Builds a snapshot with exactly one day per trip date, whatever Claude returned. */
export function snapshotFromItinerary(
  output: ItineraryOutput,
  startDate: string,
  dayCount: number,
  newId: () => string,
): ItinerarySnapshot {
  const byNumber = new Map(output.days.map((day) => [day.day_number, day]));
  const days: SnapshotDay[] = [];
  for (let n = 1; n <= dayCount; n++) {
    const day = byNumber.get(n);
    days.push({
      dayNumber: n,
      date: addDays(startDate, n - 1),
      title: day?.title.trim() || `Day ${n}`,
      summary: blankToNull(day?.summary),
      activities: sortByTime((day?.activities ?? []).map((a) => activityFromOutput(a, newId()))),
    });
  }
  return { summary: blankToNull(output.summary), days };
}

/** Short refs ("a1", "a2", ...) that Claude uses to point at activities in one edit turn. */
export function buildRefs(snapshot: ItinerarySnapshot) {
  const idByRef = new Map<string, string>();
  const refById = new Map<string, string>();
  let n = 0;
  for (const day of snapshot.days) {
    for (const activity of day.activities) {
      const ref = `a${++n}`;
      idByRef.set(ref, activity.id);
      refById.set(activity.id, ref);
    }
  }
  return { idByRef, refById };
}

/** Stable sort by start time; activities without a time stay after the one before them. */
export function sortByTime(list: SnapshotActivity[]): SnapshotActivity[] {
  let carry = "";
  const keyed = list.map((activity, index) => {
    if (activity.startTime) carry = activity.startTime;
    return { activity, index, key: carry };
  });
  keyed.sort((a, b) => (a.key === b.key ? a.index - b.index : a.key < b.key ? -1 : 1));
  return keyed.map((k) => k.activity);
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export type ApplyResult = {
  snapshot: ItinerarySnapshot;
  applied: number;
  skipped: string[];
};

export function applyEditOperations(
  original: ItinerarySnapshot,
  operations: EditOperation[],
  idByRef: Map<string, string>,
  newId: () => string,
): ApplyResult {
  const snapshot = structuredClone(original);
  const skipped: string[] = [];
  let applied = 0;

  const findDay = (dayNumber: number) => snapshot.days.find((d) => d.dayNumber === dayNumber);
  const locate = (ref: string) => {
    const id = idByRef.get(ref);
    if (!id) return null;
    for (const day of snapshot.days) {
      const index = day.activities.findIndex((a) => a.id === id);
      if (index !== -1) return { day, index };
    }
    return null;
  };

  for (const op of operations) {
    switch (op.op) {
      case "add_activity": {
        const day = findDay(op.day);
        if (!day) {
          skipped.push(`add_activity: no day ${op.day}`);
          continue;
        }
        const at = clamp(op.position, 0, day.activities.length);
        day.activities.splice(at, 0, activityFromOutput(op.activity, newId()));
        break;
      }
      case "update_activity": {
        const found = locate(op.ref);
        if (!found) {
          skipped.push(`update_activity: unknown ref ${op.ref}`);
          continue;
        }
        const activity = found.day.activities[found.index];
        if (op.start_time !== null) activity.startTime = normalizeTime(op.start_time);
        if (op.end_time !== null) activity.endTime = normalizeTime(op.end_time);
        if (op.title !== null && op.title.trim()) activity.title = op.title.trim();
        if (op.category !== null) activity.category = op.category;
        if (op.description !== null) activity.description = blankToNull(op.description);
        if (op.tips !== null) activity.tips = blankToNull(op.tips);
        if (op.cost_estimate !== null) activity.costEstimate = blankToNull(op.cost_estimate);
        if (op.place_query !== null) {
          const query = blankToNull(op.place_query);
          if (query !== activity.placeQuery) {
            activity.placeQuery = query;
            activity.placeId = null; // re-resolved by the Places enrichment pass
          }
        }
        break;
      }
      case "move_activity": {
        const found = locate(op.ref);
        const target = findDay(op.to_day);
        if (!found || !target) {
          skipped.push(`move_activity: ${found ? `no day ${op.to_day}` : `unknown ref ${op.ref}`}`);
          continue;
        }
        const [activity] = found.day.activities.splice(found.index, 1);
        target.activities.splice(clamp(op.position, 0, target.activities.length), 0, activity);
        break;
      }
      case "remove_activity": {
        const found = locate(op.ref);
        if (!found) {
          skipped.push(`remove_activity: unknown ref ${op.ref}`);
          continue;
        }
        found.day.activities.splice(found.index, 1);
        break;
      }
      case "update_day": {
        const day = findDay(op.day);
        if (!day) {
          skipped.push(`update_day: no day ${op.day}`);
          continue;
        }
        if (op.title !== null && op.title.trim()) day.title = op.title.trim();
        if (op.summary !== null) day.summary = blankToNull(op.summary);
        break;
      }
      case "swap_days": {
        const a = findDay(op.day_a);
        const b = findDay(op.day_b);
        if (!a || !b || a === b) {
          skipped.push(`swap_days: invalid days ${op.day_a} and ${op.day_b}`);
          continue;
        }
        // Dates stay put; the plans trade places.
        [a.title, b.title] = [b.title, a.title];
        [a.summary, b.summary] = [b.summary, a.summary];
        [a.activities, b.activities] = [b.activities, a.activities];
        break;
      }
    }
    applied++;
  }

  for (const day of snapshot.days) day.activities = sortByTime(day.activities);
  return { snapshot, applied, skipped };
}
