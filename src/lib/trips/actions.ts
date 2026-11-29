"use server";

import { and, desc, eq, gt } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { chatMessages, travelerProfiles, trips, tripVersions } from "@/db/schema";
import { describeAiFailure } from "@/lib/ai/client";
import { readTripRequest } from "@/lib/ai/intake";
import type { TripRequestOutput } from "@/lib/ai/schemas";
import { requireUser } from "@/lib/auth/session";
import { isIsoDate, tripLength } from "@/lib/dates";

import { saveSnapshot } from "./persist";
import { getOwnedTrip } from "./queries";
import { PACES, type Pace, type TravelerProfile } from "./types";

const MAX_TRIP_DAYS = 21;

const text = (formData: FormData, key: string, max = 1000) => {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
};

const IntakeTurns = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
  .min(1)
  .max(16);

export type IntakeResult = { reply: string; quickReplies: string[] } | { error: string };

/**
 * "Plan my trip" chat: Claude reads the conversation. If it has a destination and dates, the
 * trip is created and the browser is redirected to it (planning starts there). Otherwise
 * the reply is a follow-up question with optional quick replies.
 */
export async function planFromPrompt(input: unknown): Promise<IntakeResult> {
  const user = await requireUser("/trips/new");
  const parsed = IntakeTurns.safeParse(input);
  if (!parsed.success || parsed.data.at(-1)?.role !== "user") {
    return { error: "Tell me a bit about the trip you have in mind." };
  }
  const turns = parsed.data;
  const today = new Date().toISOString().slice(0, 10);

  let request: TripRequestOutput;
  try {
    request = await readTripRequest(turns, today);
  } catch (error) {
    console.error("[intake]", error);
    return { error: describeAiFailure(error) };
  }

  const problem = request.status === "ready" ? checkDates(request, today) : null;
  if (request.status !== "ready" || problem) {
    return {
      reply: problem ?? (request.reply.trim() || "Where would you like to go, and when?"),
      quickReplies: problem ? [] : request.quick_replies.map((q) => q.trim()).filter(Boolean).slice(0, 4),
    };
  }

  const travelerWords = turns
    .filter((t) => t.role === "user")
    .map((t) => t.content)
    .join(" / ");
  const destination = request.destination.trim().slice(0, 120);

  const [trip] = await db
    .insert(trips)
    .values({
      userId: user.id,
      title: `${destination} trip`,
      destination,
      startDate: request.start_date,
      endDate: request.end_date,
      travelers: Math.min(Math.max(request.travelers || 1, 1), 20),
      budget: request.budget.trim().slice(0, 200) || null,
      brief: {
        interests: request.interests.trim().slice(0, 1000),
        mustDo: request.must_do.trim().slice(0, 1000),
        avoid: request.avoid.trim().slice(0, 1000),
        lodgingArea: request.lodging_area.trim().slice(0, 200),
        // Keep the traveler's own words so the planner sees nuance the fields missed.
        notes: [request.notes.trim(), `In their words: ${travelerWords}`].filter(Boolean).join("\n").slice(0, 3000),
      },
    })
    .returning({ id: trips.id });

  // The trip page starts generation as soon as it sees a draft trip.
  redirect(`/trips/${trip.id}`);
}

function checkDates(request: TripRequestOutput, today: string): string | null {
  if (!request.destination.trim()) return "Where would you like to go?";
  if (!isIsoDate(request.start_date) || !isIsoDate(request.end_date)) return "Which dates are you thinking of?";
  if (request.start_date < today) return "Those dates are in the past. When would you like to go?";
  const days = tripLength(request.start_date, request.end_date);
  if (days < 1) return "The end date comes before the start. Which dates did you mean?";
  if (days > MAX_TRIP_DAYS) return `I can plan up to ${MAX_TRIP_DAYS} days for now. Could you pick a shorter stretch?`;
  return null;
}

export async function deleteTrip(tripId: string) {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (trip) await db.delete(trips).where(eq(trips.id, trip.id));
  redirect("/trips");
}

/** Restores the itinerary to how it was before the given (most recent) chat change. */
export async function undoChange(tripId: string, messageId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: "Trip not found." };

  const [message] = await db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.id, messageId), eq(chatMessages.tripId, trip.id)))
    .limit(1);
  if (!message || message.role !== "assistant" || message.undone || !message.versionId) {
    return { error: "That change can't be undone." };
  }

  // Undo only the latest change; later changes were built on top of it. Compare ids, not
  // timestamps: Postgres keeps microseconds but a JS Date only milliseconds, so a
  // `created_at > message.createdAt` check would match the message itself.
  const [latest] = await db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.tripId, trip.id),
        eq(chatMessages.role, "assistant"),
        gt(chatMessages.changeCount, 0),
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(1);
  if (latest?.id !== message.id) return { error: "Only the most recent change can be undone." };

  const [version] = await db
    .select({ snapshot: tripVersions.snapshot })
    .from(tripVersions)
    .where(and(eq(tripVersions.id, message.versionId), eq(tripVersions.tripId, trip.id)))
    .limit(1);
  if (!version) return { error: "The saved version is missing." };

  await saveSnapshot(trip.id, version.snapshot);
  await db.update(chatMessages).set({ undone: true }).where(eq(chatMessages.id, message.id));
  refresh();
  return {};
}

export type ProfileFormState = { error?: string; saved?: boolean };

export async function saveProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const user = await requireUser("/profile");

  const paceInput = text(formData, "pace", 20);
  const pace: Pace = (PACES as readonly string[]).includes(paceInput) ? (paceInput as Pace) : "balanced";
  const preferences: TravelerProfile = {
    pace,
    dayStart: text(formData, "dayStart", 5),
    dayEnd: text(formData, "dayEnd", 5),
    dailyBudget: text(formData, "dailyBudget", 200),
    interests: text(formData, "interests"),
    food: text(formData, "food"),
    transport: text(formData, "transport", 300),
    homeAirport: text(formData, "homeAirport", 100),
    avoid: text(formData, "avoid"),
    notes: text(formData, "notes", 2000),
  };

  await db
    .insert(travelerProfiles)
    .values({ userId: user.id, preferences })
    .onConflictDoUpdate({ target: travelerProfiles.userId, set: { preferences } });

  return { saved: true };
}
