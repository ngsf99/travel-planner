import { and, eq, inArray, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { trips } from "@/db/schema";
import { fmt } from "@/i18n/format";
import { getRequestT } from "@/i18n/server";
import { describeAiFailure } from "@/lib/ai/client";
import { generateItinerary } from "@/lib/ai/itinerary";
import { planningBudget } from "@/lib/budget/prompt";
import { getUserId } from "@/lib/auth/session";
import { ndjsonResponse } from "@/lib/ndjson";
import { enrichSnapshot } from "@/lib/places/enrich";
import { type LatLng, placesConfigured, searchPlace } from "@/lib/places/google";
import { recordVersion, saveSnapshot } from "@/lib/trips/persist";
import { getOwnedTrip, getProfile, toPromptTrip } from "@/lib/trips/queries";
import { recordUsage } from "@/lib/usage/track";

// A long trip can take a few minutes to plan.
export const maxDuration = 300;

const STALE_AFTER_MS = 6 * 60 * 1000;

export async function POST(_request: Request, ctx: RouteContext<"/api/trips/[id]/generate">) {
  const { t } = await getRequestT();
  const g = t.trip.generate;
  const userId = await getUserId();
  if (!userId) return Response.json({ error: t.errors.signIn }, { status: 401 });

  const { id } = await ctx.params;
  const trip = await getOwnedTrip(id, userId);
  if (!trip) return Response.json({ error: t.errors.tripNotFound }, { status: 404 });

  // Claim the job atomically so a double click (or React's dev double-render) can't start
  // two runs. A run stuck in "generating" for too long can be claimed again.
  const [claimed] = await db
    .update(trips)
    .set({ status: "generating", statusMessage: null })
    .where(
      and(
        eq(trips.id, trip.id),
        or(
          inArray(trips.status, ["draft", "failed"]),
          and(eq(trips.status, "generating"), lt(trips.updatedAt, new Date(Date.now() - STALE_AFTER_MS))),
        ),
      ),
    )
    .returning({ id: trips.id });
  if (!claimed) {
    return Response.json({ error: t.errors.alreadyPlanning }, { status: 409 });
  }
  await recordUsage("plan", { userId });

  return ndjsonResponse(t.errors.generic, async (send) => {
    try {
      const profile = await getProfile(userId);
      send({ type: "status", message: g.thinking });
      const budget = planningBudget({
        amount: trip.budgetAmount,
        currency: trip.budgetCurrency,
        travelers: trip.travelers,
        limits: trip.extraCosts?.limits,
      });
      const { title, snapshot } = await generateItinerary(
        toPromptTrip(trip),
        profile,
        (day, count) => send({ type: "status", message: fmt(g.writingDay, { day, count }) }),
        budget,
      );

      let finalSnapshot = snapshot;
      let center: LatLng | null =
        trip.centerLat !== null && trip.centerLng !== null ? { lat: trip.centerLat, lng: trip.centerLng } : null;
      if (placesConfigured()) {
        send({ type: "status", message: g.mapping });
        if (!center) {
          const destination = await searchPlace(trip.destination);
          if (destination) center = { lat: destination.lat, lng: destination.lng };
        }
        const enriched = await enrichSnapshot(snapshot, center);
        finalSnapshot = enriched.snapshot;
        if (enriched.missed) {
          send({ type: "status", message: fmt(g.matched, { resolved: enriched.resolved, missed: enriched.missed }) });
        }
      }

      await saveSnapshot(trip.id, finalSnapshot, {
        title: title || trip.title,
        status: "ready",
        statusMessage: null,
        centerLat: center?.lat ?? null,
        centerLng: center?.lng ?? null,
      });
      await recordVersion(trip.id, finalSnapshot, "Generated itinerary");
      send({ type: "done" });
    } catch (error) {
      console.error("[generate]", error);
      const message = describeAiFailure(error, t);
      await db.update(trips).set({ status: "failed", statusMessage: message }).where(eq(trips.id, trip.id));
      send({ type: "error", message });
    }
  });
}
