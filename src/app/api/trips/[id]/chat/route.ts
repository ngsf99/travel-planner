import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { db } from "@/db";
import { chatMessages } from "@/db/schema";
import { getRequestT } from "@/i18n/server";
import { describeAiFailure } from "@/lib/ai/client";
import { proposeEdits } from "@/lib/ai/itinerary";
import { editingBudget } from "@/lib/budget/prompt";
import { getUserId } from "@/lib/auth/session";
import { ndjsonResponse } from "@/lib/ndjson";
import { enrichSnapshot } from "@/lib/places/enrich";
import { applyEditOperations } from "@/lib/trips/apply-ops";
import { recordVersion, saveSnapshot } from "@/lib/trips/persist";
import { getOwnedTrip, getProfile, loadChatHistory, loadSnapshot, toPromptTrip, tripBudget } from "@/lib/trips/queries";
import { recordUsage } from "@/lib/usage/track";

export const maxDuration = 180;

const Body = z.object({ message: z.string().trim().min(1).max(2000) });

export async function POST(request: Request, ctx: RouteContext<"/api/trips/[id]/chat">) {
  const { t } = await getRequestT();
  const userId = await getUserId();
  if (!userId) return Response.json({ error: t.errors.signIn }, { status: 401 });

  const { id } = await ctx.params;
  const trip = await getOwnedTrip(id, userId);
  if (!trip) return Response.json({ error: t.errors.tripNotFound }, { status: 404 });
  if (trip.status !== "ready") {
    return Response.json({ error: t.errors.waitForPlan }, { status: 409 });
  }

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: t.errors.typeMessage }, { status: 400 });
  const userText = parsed.data.message;

  // History is read before the new message is saved, so it ends on the previous turn.
  const [profile, snapshot, history] = await Promise.all([
    getProfile(userId),
    loadSnapshot(trip),
    loadChatHistory(trip.id),
  ]);
  const [userMessage] = await db
    .insert(chatMessages)
    .values({ tripId: trip.id, role: "user", content: userText })
    .returning({ id: chatMessages.id });
  await recordUsage("edit", { userId });

  return ndjsonResponse(t.errors.generic, async (send) => {
    try {
      send({ type: "status", message: t.trip.chat.reading });
      // The budget, estimate and limits, from the caches only, so the assistant can keep to them.
      const { budget, spending } = await tripBudget(trip, profile, snapshot);
      const result = await proposeEdits({
        trip: toPromptTrip(trip),
        profile,
        snapshot,
        history,
        request: userText,
        budget: editingBudget(budget, spending, snapshot),
      });

      let changeCount = 0;
      let versionId: string | null = null;
      if (result.operations.length > 0) {
        const applied = applyEditOperations(snapshot, result.operations, result.idByRef, randomUUID);
        if (applied.skipped.length) console.warn("[chat] skipped operations:", applied.skipped);
        if (applied.applied > 0) {
          send({ type: "status", message: t.trip.chat.applying });
          const center =
            trip.centerLat !== null && trip.centerLng !== null ? { lat: trip.centerLat, lng: trip.centerLng } : null;
          const enriched = await enrichSnapshot(applied.snapshot, center);
          versionId = await recordVersion(trip.id, snapshot, `Before: ${userText}`);
          await saveSnapshot(trip.id, enriched.snapshot);
          changeCount = applied.applied;
        }
      }

      await db.insert(chatMessages).values({
        tripId: trip.id,
        role: "assistant",
        content: result.reply.trim() || t.trip.chat.done,
        versionId,
        changeCount,
      });
      send({ type: "done", changeCount });
    } catch (error) {
      console.error("[chat]", error);
      // Drop the unanswered message so the conversation stays clean; the UI keeps the text for a retry.
      await db.delete(chatMessages).where(eq(chatMessages.id, userMessage.id));
      send({ type: "error", message: describeAiFailure(error, t) });
    }
  });
}
