"use server";

import { and, desc, eq, gt } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { chatMessages, travelerProfiles, trips, tripVersions } from "@/db/schema";
import { suggestClothing } from "@/lib/ai/clothing";
import { AiError, describeAiFailure } from "@/lib/ai/client";
import { readTripRequest } from "@/lib/ai/intake";
import type { TripRequestOutput } from "@/lib/ai/schemas";
import { requireUser } from "@/lib/auth/session";
import { isIsoDate, tripLength } from "@/lib/dates";
import { type LatLng, placesConfigured, searchPlace } from "@/lib/places/google";
import { RoutesError } from "@/lib/routes/google";
import { fillMissingLegs, legPairs } from "@/lib/routes/legs";
import { costTexts, fillMissingCosts } from "@/lib/budget/costs";
import { mainArea, typicalTemperatures, WeatherError } from "@/lib/weather/open-meteo";

import { saveSnapshot } from "./persist";
import { getOwnedTrip, loadPlaces, loadSnapshot, toPromptTrip, toTripMeta } from "./queries";
import { isCurrency, PACES, type Pace, type TravelerProfile, type TripWeather } from "./types";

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
    homeCurrency: isCurrency(text(formData, "homeCurrency", 3)) ? text(formData, "homeCurrency", 3) : "USD",
    avoid: text(formData, "avoid"),
    notes: text(formData, "notes", 2000),
  };

  await db
    .insert(travelerProfiles)
    .values({ userId: user.id, preferences })
    .onConflictDoUpdate({ target: travelerProfiles.userId, set: { preferences } });

  return { saved: true };
}

export type WeatherResult = { weather: TripWeather } | { error: string };

/**
 * Typical temperatures for the trip's dates plus Claude's advice on what to wear. Worked out
 * the first time a planned trip is opened, then saved on the trip (and redone if its dates change).
 */
export async function loadTripWeather(tripId: string): Promise<WeatherResult> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: "Trip not found." };
  const saved = toTripMeta(trip).weather;
  if (saved) return { weather: saved };
  if (trip.status !== "ready") return { error: "Plan the trip first." };

  try {
    const snapshot = await loadSnapshot(trip);
    const placesById = await loadPlaces(snapshot);
    const stops = snapshot.days.flatMap((day) =>
      day.activities.flatMap((a) => (a.placeId && placesById[a.placeId] ? [placesById[a.placeId]] : [])),
    );
    // Temperatures where most stops are clustered, then the map center, then wherever Places puts the destination.
    let point: LatLng | null =
      mainArea(stops) ??
      (trip.centerLat !== null && trip.centerLng !== null ? { lat: trip.centerLat, lng: trip.centerLng } : null);
    if (!point && placesConfigured()) {
      const place = await searchPlace(trip.destination);
      if (place) point = { lat: place.lat, lng: place.lng };
    }
    if (!point) return { error: "Couldn't find this destination on the map, so there's no weather for it." };

    const today = new Date().toISOString().slice(0, 10);
    const temps = await typicalTemperatures(point, trip.startDate, trip.endDate, today);
    const clothing = await suggestClothing({ trip: toPromptTrip(trip), snapshot, ...temps });

    const weather: TripWeather = {
      startDate: trip.startDate,
      endDate: trip.endDate,
      ...temps,
      clothing: {
        summary: clothing.summary.trim(),
        wear: tidyList(clothing.wear, 7),
        tips: tidyList(clothing.tips, 3),
      },
    };
    await db.update(trips).set({ weather }).where(eq(trips.id, trip.id));
    return { weather };
  } catch (error) {
    console.error("[weather]", error);
    return { error: error instanceof WeatherError ? error.message : describeAiFailure(error) };
  }
}

const tidyList = (items: string[], max: number) =>
  items
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, max);

/** In-progress travel-time fills by trip id (per server process). */
const fillsInFlight = new Map<string, Promise<void>>();

/**
 * Looks up travel times for any legs of the itinerary that aren't cached yet (Routes API) and
 * saves them. The page calls this after it renders with legs missing, then refreshes.
 */
export async function fillTravelTimes(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: "Trip not found." };
  if (trip.status !== "ready" || !placesConfigured()) return {};

  try {
    // Two tabs opening the same trip at once share one lookup (and one Claude estimate).
    let run = fillsInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        const snapshot = await loadSnapshot(trip);
        await fillMissingLegs(legPairs(snapshot, await loadPlaces(snapshot)));
      })().finally(() => fillsInFlight.delete(trip.id));
      fillsInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[routes]", error);
    return {
      error:
        error instanceof RoutesError
          ? error.message
          : error instanceof AiError
            ? `Couldn't estimate train and bus routes: ${error.message}`
            : "Couldn't get some travel times. Try reloading the page.",
    };
  }
}

const costFillsInFlight = new Map<string, Promise<void>>();

/**
 * Reads the stops' cost texts that aren't in the cache yet into numbers (one Claude call per
 * 80 texts). The page calls this when it renders with costs pending, then refreshes.
 */
export async function fillCostEstimates(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: "Trip not found." };
  if (trip.status !== "ready") return {};

  try {
    let run = costFillsInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        await fillMissingCosts(trip.destination, costTexts(await loadSnapshot(trip)));
      })().finally(() => costFillsInFlight.delete(trip.id));
      costFillsInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[costs]", error);
    return { error: `Couldn't read the costs in your plan: ${describeAiFailure(error)}` };
  }
}

const BudgetInput = z.object({
  amount: z.number().positive().max(1_000_000_000).nullable(),
  currency: z.string().refine(isCurrency, "Pick a currency from the list."),
});

/** Sets (or, with a null amount, clears) the traveler's budget for the whole trip. */
export async function setTripBudget(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: "Trip not found." };
  const parsed = BudgetInput.safeParse(input);
  if (!parsed.success) return { error: "Enter an amount above zero." };

  const { amount, currency } = parsed.data;
  await db
    .update(trips)
    .set({ budgetAmount: amount, budgetCurrency: amount === null ? null : currency })
    .where(eq(trips.id, trip.id));
  refresh();
  return {};
}
