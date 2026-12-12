"use server";

import { randomBytes, randomUUID } from "node:crypto";

import { and, desc, eq, gt } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { localePath } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt, type Vars } from "@/i18n/format";
import { getRequestLocale, getRequestT } from "@/i18n/server";
import { activities, chatMessages, travelerProfiles, tripBookings, tripExpenses, trips, tripVersions } from "@/db/schema";
import { suggestClothing } from "@/lib/ai/clothing";
import { AiError, describeAiFailure } from "@/lib/ai/client";
import { readTripRequest } from "@/lib/ai/intake";
import type { TripRequestOutput } from "@/lib/ai/schemas";
import { requireUser } from "@/lib/auth/session";
import { isIsoDate, tripLength } from "@/lib/dates";
import { AppError, type ErrorKey, errorText, issueText } from "@/lib/errors";
import { hoursMissing } from "@/lib/hours/check";
import { type LatLng, placeHours, placesConfigured, saveHours, searchPlace } from "@/lib/places/google";
import { RoutesError } from "@/lib/routes/google";
import { fillMissingLegs, legPairs } from "@/lib/routes/legs";
import { cachedCosts, costTexts, fillMissingCosts } from "@/lib/budget/costs";
import { fillExtras, saveExtras } from "@/lib/budget/extras";
import { fillStopEstimates, stopRequests } from "@/lib/budget/stops";
import { fillBookAhead, saveBookAhead } from "@/lib/book-ahead/fill";
import { mainCurrency } from "@/lib/budget/summary";
import { mainArea, typicalTemperatures } from "@/lib/weather/open-meteo";
import { deleteTripCalendar, GoogleCalendarError, syncTripCalendar } from "@/lib/calendar/google";
import { bookingReminderEvents, stopEvents, todayIn } from "@/lib/calendar/ics";
import { tripTimeZone } from "@/lib/calendar/trip";
import { cachedVideos, fillMissingVideos, videoPlaceIds, videosConfigured } from "@/lib/videos/youtube";

import { saveSnapshot } from "./persist";
import {
  getOwnedTrip,
  getProfile,
  getTripWorkspace,
  isUuid,
  loadPlaces,
  loadSnapshot,
  toPromptTrip,
  toTripMeta,
} from "./queries";
import {
  COST_UNITS,
  type CostBasis,
  EXPENSE_CATEGORIES,
  LIMIT_KEYS,
  EXTRA_KINDS,
  isCurrency,
  PACES,
  PAID_STATUSES,
  PAY_AT,
  PAY_METHODS,
  type Pace,
  type TravelerProfile,
  type TripWeather,
} from "./types";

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
  const { t, locale } = await getRequestT();
  const words = t.newTrip.intake;
  const parsed = IntakeTurns.safeParse(input);
  if (!parsed.success || parsed.data.at(-1)?.role !== "user") {
    return { error: words.empty };
  }
  const turns = parsed.data;
  const today = new Date().toISOString().slice(0, 10);

  let request: TripRequestOutput;
  try {
    request = await readTripRequest(turns, today, locale);
  } catch (error) {
    console.error("[intake]", error);
    return { error: describeAiFailure(error, t) };
  }

  const problem = request.status === "ready" ? checkDates(request, today, t) : null;
  if (request.status !== "ready" || problem) {
    return {
      reply: problem ?? (request.reply.trim() || words.whereWhen),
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
      title: fmt(words.draftTitle, { destination }),
      destination,
      startDate: request.start_date,
      endDate: request.end_date,
      travelers: Math.min(Math.max(request.travelers || 1, 1), 20),
      budget: request.budget.trim().slice(0, 200) || null,
      // The AI writes this trip's plan, notes and advice in the language it was asked for in.
      language: locale,
      // A money amount in the request becomes the trip budget the planner works to.
      ...(request.budget_amount > 0 &&
      request.budget_amount <= 1_000_000_000 &&
      isCurrency(request.budget_currency.trim().toUpperCase())
        ? { budgetAmount: request.budget_amount, budgetCurrency: request.budget_currency.trim().toUpperCase() }
        : {}),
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
  redirect(localePath(locale, `/trips/${trip.id}`));
}

function checkDates(request: TripRequestOutput, today: string, t: Dictionary): string | null {
  const words = t.newTrip.intake;
  if (!request.destination.trim()) return words.where;
  if (!isIsoDate(request.start_date) || !isIsoDate(request.end_date)) return words.dates;
  if (request.start_date < today) return words.past;
  const days = tripLength(request.start_date, request.end_date);
  if (days < 1) return words.endBeforeStart;
  if (days > MAX_TRIP_DAYS) return fmt(words.tooLong, { max: MAX_TRIP_DAYS });
  return null;
}

export async function deleteTrip(tripId: string) {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (trip) await db.delete(trips).where(eq(trips.id, trip.id));
  redirect(localePath(await getRequestLocale(), "/trips"));
}

/** Restores the itinerary to how it was before the given (most recent) chat change. */
export async function undoChange(tripId: string, messageId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };

  const [message] = await db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.id, messageId), eq(chatMessages.tripId, trip.id)))
    .limit(1);
  if (!message || message.role !== "assistant" || message.undone || !message.versionId) {
    return { error: await fail("cantUndo") };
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
  if (latest?.id !== message.id) return { error: await fail("onlyLatestUndo") };

  const [version] = await db
    .select({ snapshot: tripVersions.snapshot })
    .from(tripVersions)
    .where(and(eq(tripVersions.id, message.versionId), eq(tripVersions.tripId, trip.id)))
    .limit(1);
  if (!version) return { error: await fail("versionMissing") };

  await saveSnapshot(trip.id, version.snapshot);
  await db.update(chatMessages).set({ undone: true }).where(eq(chatMessages.id, message.id));
  refresh();
  return {};
}

export type ProfileFormState = { error?: string; saved?: boolean };

/** "2.5" for a sane percent (0–10), else "" (not set). */
function cardFee(value: string): string {
  const percent = Number(value.replace("%", "").trim());
  return value.trim() !== "" && Number.isFinite(percent) && percent >= 0 && percent <= 10 ? String(percent) : "";
}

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
    passport: text(formData, "passport", 60),
    cardFeePercent: cardFee(text(formData, "cardFeePercent", 10)),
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
  if (!trip) return { error: await fail("tripNotFound") };
  const saved = toTripMeta(trip).weather;
  if (saved) return { weather: saved };
  if (trip.status !== "ready") return { error: await fail("planFirst") };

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
    if (!point) return { error: await fail("noWeatherPlace") };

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
    return { error: await aiReason(error) };
  }
}

/** An error for the page, in its language (the locale cookie). */
async function fail(code: ErrorKey, vars?: Vars): Promise<string> {
  return errorText(code, (await getRequestT()).t, vars);
}

/** What went wrong with an AI, Google or weather call, in the page's language. */
async function aiReason(error: unknown): Promise<string> {
  return describeAiFailure(error, (await getRequestT()).t);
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
  if (!trip) return { error: await fail("tripNotFound") };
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
          ? await aiReason(error)
          : error instanceof AiError
            ? await fail("transitEstimate", { reason: await aiReason(error) })
            : await fail("travelTimes"),
    };
  }
}

/**
 * Fetches opening hours for the plan's places that were cached before hours were kept, so the
 * timeline can check them. Google only, no AI. The page calls this when hours are missing.
 */
export async function fillOpeningHours(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.status !== "ready" || !placesConfigured()) return {};

  const snapshot = await loadSnapshot(trip);
  const ids = hoursMissing(snapshot, await loadPlaces(snapshot));
  let failed = 0;
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(
      ids.slice(i, i + 4).map(async (id) => {
        const hours = await placeHours(id);
        if (hours) await saveHours(id, hours);
        else failed++;
      }),
    );
  }
  return failed ? { error: await fail("openingHours") } : {};
}

const videoFillsInFlight = new Map<string, Promise<void>>();

/**
 * Finds up to 2 short YouTube videos for each stop that doesn't have them yet (one search per
 * place, cached for every trip). No AI. The page calls this when videos are missing.
 */
export async function fillStopVideos(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.status !== "ready" || !videosConfigured()) return {};

  try {
    let run = videoFillsInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        const snapshot = await loadSnapshot(trip);
        const { missing } = await cachedVideos(videoPlaceIds(snapshot), trip.language);
        await fillMissingVideos(missing, await loadPlaces(snapshot), trip.destination, trip.language);
      })().finally(() => videoFillsInFlight.delete(trip.id));
      videoFillsInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[youtube]", error);
    return { error: await fail(error instanceof AppError ? error.code : "videos") };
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
  if (!trip) return { error: await fail("tripNotFound") };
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
    return { error: await fail("readCosts", { reason: await aiReason(error) }) };
  }
}

const BudgetInput = z.object({
  amount: z.number().positive().max(1_000_000_000).nullable(),
  currency: z.string().refine(isCurrency, "pickCurrency"),
});

/** Sets (or, with a null amount, clears) the traveler's budget for the whole trip. */
export async function setTripBudget(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = BudgetInput.safeParse(input);
  if (!parsed.success) return { error: await fail("amountAboveZero") };

  const { amount, currency } = parsed.data;
  await db
    .update(trips)
    .set({ budgetAmount: amount, budgetCurrency: amount === null ? null : currency })
    .where(eq(trips.id, trip.id));
  refresh();
  return {};
}

const extrasFillsInFlight = new Map<string, Promise<void>>();

/**
 * Estimates the trip costs the stops don't cover (getting there, stay, transfers, getting around,
 * meals) with one Claude call. The page calls this when the trip or plan changed since the last
 * estimate, then refreshes.
 */
export async function fillTripExtras(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.status !== "ready") return {};

  try {
    let run = extrasFillsInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        const [snapshot, profile] = await Promise.all([loadSnapshot(trip), getProfile(user.id)]);
        const [placesById, costs] = await Promise.all([
          loadPlaces(snapshot),
          cachedCosts(trip.destination, costTexts(snapshot)),
        ]);
        const currency = mainCurrency(costs.parsed.values(), trip.extraCosts);
        await fillExtras({ trip, profile, snapshot, placesById, currency });
      })().finally(() => extrasFillsInFlight.delete(trip.id));
      extrasFillsInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[extras]", error);
    return { error: await fail("tripCosts", { reason: await aiReason(error) }) };
  }
}

const ESTIMATE_IDS = EXTRA_KINDS.filter((kind) => kind !== "custom") as [
  Exclude<(typeof EXTRA_KINDS)[number], "custom">,
  ...Exclude<(typeof EXTRA_KINDS)[number], "custom">[],
];

const BasisInput = z.object({
  amount: z.number().min(0).max(1_000_000_000),
  currency: z.string().refine(isCurrency, "pickCurrency"),
  per: z.enum(["person", "group"]),
  unit: z.enum(COST_UNITS),
});

const CostChange = z.discriminatedUnion("type", [
  // The traveler's own number for an estimate; null takes it out of the total.
  z.object({ type: z.literal("override"), id: z.enum(ESTIMATE_IDS), basis: BasisInput.nullable() }),
  // Back to the estimate.
  z.object({ type: z.literal("reset"), id: z.enum(ESTIMATE_IDS) }),
  // Add (id null) or change one of the traveler's own items.
  z.object({
    type: z.literal("item"),
    id: z.string().max(40).nullable(),
    label: z.string().trim().min(1).max(80),
    basis: BasisInput,
  }),
  z.object({ type: z.literal("remove_item"), id: z.string().max(40) }),
  z.object({ type: z.literal("buffer"), percent: z.number().int().min(0).max(50) }),
  // Set (or, with a null basis, remove) a spending limit.
  z.object({ type: z.literal("limit"), key: z.enum(LIMIT_KEYS), basis: BasisInput.nullable() }),
]);

const MAX_ITEMS = 40;

const toBasis = (input: z.infer<typeof BasisInput>): CostBasis => ({
  amount: { min: input.amount, max: input.amount },
  currency: input.currency,
  per: input.per,
  unit: input.unit,
});

/** Changes the traveler's side of the trip costs: their own numbers, their own items, the buffer. */
export async function updateTripCosts(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = CostChange.safeParse(input);
  if (!parsed.success) return { error: issueText(parsed.error.issues[0]?.message, "checkAmount", (await getRequestT()).t) };

  const change = parsed.data;
  const current = trip.extraCosts ?? {};
  switch (change.type) {
    case "override":
      await saveExtras(trip.id, {
        overrides: { ...current.overrides, [change.id]: { basis: change.basis && toBasis(change.basis) } },
      });
      break;
    case "reset": {
      const overrides = { ...current.overrides };
      delete overrides[change.id];
      await saveExtras(trip.id, { overrides });
      break;
    }
    case "item": {
      const items = current.items ?? [];
      const item = { id: change.id ?? randomUUID().slice(0, 8), label: change.label, basis: toBasis(change.basis) };
      const exists = items.some((i) => i.id === item.id);
      if (!exists && items.length >= MAX_ITEMS) return { error: await fail("maxItems", { max: MAX_ITEMS }) };
      await saveExtras(trip.id, { items: exists ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item] });
      break;
    }
    case "remove_item":
      await saveExtras(trip.id, { items: (current.items ?? []).filter((i) => i.id !== change.id) });
      break;
    case "buffer":
      await saveExtras(trip.id, { bufferPercent: change.percent });
      break;
    case "limit": {
      const limits = { ...current.limits };
      if (change.basis) limits[change.key] = toBasis({ ...change.basis, unit: change.key === "daily" ? "day" : change.basis.unit });
      else delete limits[change.key];
      await saveExtras(trip.id, { limits });
      break;
    }
  }
  refresh();
  return {};
}

const StopCostInput = z.object({ activityId: z.string().uuid(), text: z.string().trim().max(120) });

/**
 * Sets a stop's price note to the traveler's own ("¥2,500 pp", "€30 for both"); empty clears it.
 * It's read into numbers like any other cost note.
 */
export async function setStopCost(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = StopCostInput.safeParse(input);
  if (!parsed.success) return { error: await fail("priceTooLong") };

  const { activityId, text: costText } = parsed.data;
  const [updated] = await db
    .update(activities)
    .set({ costEstimate: costText || null })
    .where(and(eq(activities.id, activityId), eq(activities.tripId, trip.id)))
    .returning({ id: activities.id });
  if (!updated) return { error: await fail("stopGone") };
  // A new updatedAt so the page reads the new price even if another one is still pending.
  await db.update(trips).set({ updatedAt: new Date() }).where(eq(trips.id, trip.id));
  refresh();
  return {};
}

const stopFillsInFlight = new Map<string, Promise<void>>();

/**
 * Guesses prices for stops the plan doesn't price, and children's prices for per-person ones,
 * once every cost note has been read. The page calls this when those guesses are out of date.
 */
export async function fillStopGuesses(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.status !== "ready") return {};

  try {
    let run = stopFillsInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        const snapshot = await loadSnapshot(trip);
        const costs = await cachedCosts(trip.destination, costTexts(snapshot));
        if (costs.missing.length > 0) return; // the cost reading runs first; the page asks again after
        const requests = stopRequests(snapshot, costs.parsed, trip.childAges);
        if (requests.length === 0) return;
        const currency = mainCurrency(costs.parsed.values(), trip.extraCosts);
        await fillStopEstimates({ trip, requests, currency });
      })().finally(() => stopFillsInFlight.delete(trip.id));
      stopFillsInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[stops]", error);
    return { error: await fail("missingPrices", { reason: await aiReason(error) }) };
  }
}

const TravelersInput = z.object({
  adults: z.number().int().min(1).max(20),
  childAges: z.array(z.number().int().min(0).max(17)).max(10),
  names: z.array(z.string().trim().max(40)).max(20).default([]),
});

/** Sets who's going: the number of adults and each child's age. */
export async function setTravelers(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = TravelersInput.safeParse(input);
  if (!parsed.success) return { error: await fail("checkTravelers") };

  const { adults, childAges, names } = parsed.data;
  await db
    .update(trips)
    .set({
      travelers: adults + childAges.length,
      childAges,
      travelerNames: names.slice(0, adults).some(Boolean) ? names.slice(0, adults) : [],
    })
    .where(eq(trips.id, trip.id));
  refresh();
  return {};
}

/** Adults are p0, p1...; children c0, c1... */
const PERSON_ID = /^[pc]\d{1,2}$/;

const BookingInput = z.object({
  itemKey: z.string().regex(/^(stop|cost):[\w-]{1,64}$/),
  label: z.string().trim().min(1).max(120),
  amount: z.number().min(0).max(1_000_000_000),
  currency: z.string().refine(isCurrency, "pickCurrency"),
  per: z.enum(["person", "group"]),
  unit: z.enum(COST_UNITS),
  paidStatus: z.enum(PAID_STATUSES),
  paidAmount: z.number().min(0).max(1_000_000_000),
  dueDate: z.string().refine(isIsoDate, "pickDate").nullable(),
  payAt: z.enum(PAY_AT).nullable(),
  method: z.enum(PAY_METHODS).nullable(),
  paidBy: z.string().regex(PERSON_ID).nullable(),
  confirmation: z.string().trim().max(80),
  notes: z.string().trim().max(500),
});

/** Marks a stop or trip cost as booked (or updates the booking): real price, what's paid, what's due. */
export async function saveBooking(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = BookingInput.safeParse(input);
  if (!parsed.success) return { error: issueText(parsed.error.issues[0]?.message, "checkBooking", (await getRequestT()).t) };

  const booking = parsed.data;
  if (booking.itemKey.startsWith("stop:")) {
    const activityId = booking.itemKey.slice(5);
    const [found] = await db
      .select({ id: activities.id })
      .from(activities)
      .where(and(eq(activities.id, activityId), eq(activities.tripId, trip.id)))
      .limit(1);
    if (!found) return { error: await fail("stopGone") };
  }
  const values = {
    label: booking.label,
    amount: booking.amount,
    currency: booking.currency,
    per: booking.per,
    unit: booking.unit,
    paidStatus: booking.paidStatus,
    paidAmount: booking.paidStatus === "part" ? booking.paidAmount : 0,
    dueDate: booking.dueDate,
    payAt: booking.payAt,
    method: booking.method,
    paidBy: booking.paidBy,
    confirmation: booking.confirmation || null,
    notes: booking.notes || null,
  };
  await db
    .insert(tripBookings)
    .values({ tripId: trip.id, itemKey: booking.itemKey, ...values })
    .onConflictDoUpdate({ target: [tripBookings.tripId, tripBookings.itemKey], set: values });
  refresh();
  return {};
}

/** Removes a booking, so the item goes back to its estimate (or its plan price). */
export async function removeBooking(tripId: string, itemKey: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  await db.delete(tripBookings).where(and(eq(tripBookings.tripId, trip.id), eq(tripBookings.itemKey, itemKey)));
  refresh();
  return {};
}

const ExpenseInput = z.object({
  id: z.string().uuid().nullable(),
  kind: z.enum(["expense", "settlement"]),
  dayNumber: z.number().int().min(1).max(60).nullable(),
  label: z.string().trim().min(1).max(120),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.number().positive().max(1_000_000_000),
  currency: z.string().refine(isCurrency, "pickCurrency"),
  activityId: z.string().uuid().nullable(),
  paidBy: z.string().regex(PERSON_ID),
  shares: z
    .record(z.string().regex(PERSON_ID), z.number().min(0).max(1_000_000_000))
    .refine((shares) => Object.values(shares).some((w) => w > 0), "pickSplit"),
  method: z.enum(PAY_METHODS).nullable(),
  note: z.string().trim().max(500),
});

/** Logs (or edits) money spent on the trip, or a settlement between travelers. */
export async function saveExpense(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = ExpenseInput.safeParse(input);
  if (!parsed.success) return { error: issueText(parsed.error.issues[0]?.message, "checkAmount", (await getRequestT()).t) };

  const { id, ...expense } = parsed.data;
  const values = { ...expense, note: expense.note || null };
  if (id) {
    const [updated] = await db
      .update(tripExpenses)
      .set(values)
      .where(and(eq(tripExpenses.id, id), eq(tripExpenses.tripId, trip.id)))
      .returning({ id: tripExpenses.id });
    if (!updated) return { error: await fail("entryGone") };
  } else {
    await db.insert(tripExpenses).values({ tripId: trip.id, ...values });
  }
  refresh();
  return {};
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (!isUuid(expenseId)) return { error: await fail("entryGone") };
  await db.delete(tripExpenses).where(and(eq(tripExpenses.id, expenseId), eq(tripExpenses.tripId, trip.id)));
  refresh();
  return {};
}

const bookAheadInFlight = new Map<string, Promise<void>>();

/** Works out what to book ahead (one Claude call); the page calls this when the stops or dates changed. */
export async function fillBookAheadAdvice(tripId: string): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.status !== "ready") return {};

  try {
    let run = bookAheadInFlight.get(trip.id);
    if (!run) {
      run = (async () => {
        const snapshot = await loadSnapshot(trip);
        const placesById = await loadPlaces(snapshot);
        await fillBookAhead({ trip, snapshot, placesById, today: new Date().toISOString().slice(0, 10) });
      })().finally(() => bookAheadInFlight.delete(trip.id));
      bookAheadInFlight.set(trip.id, run);
    }
    await run;
    return {};
  } catch (error) {
    console.error("[book-ahead]", error);
    return { error: await fail("bookAhead", { reason: await aiReason(error) }) };
  }
}

const DismissInput = z.object({ key: z.string().regex(/^(stop|cost):[\w-]{1,64}$/), dismissed: z.boolean() });

/** "Walk-in is fine" (or undo it) for one book-ahead item. */
export async function setBookAheadDismissed(tripId: string, input: unknown): Promise<{ error?: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  const parsed = DismissInput.safeParse(input);
  if (!parsed.success) return { error: await fail("itemGone") };

  const { key, dismissed } = parsed.data;
  const current = new Set(trip.bookAhead?.dismissed ?? []);
  if (dismissed) current.add(key);
  else current.delete(key);
  await saveBookAhead(trip.id, { dismissed: [...current] });
  refresh();
  return {};
}

/**
 * Turns the read-only share link on (keeping the current link), gives it a new secret so old
 * links stop working (`renew`), or turns it off. Returns the token, or null when off.
 */
export async function setTripSharing(
  tripId: string,
  mode: "on" | "renew" | "off",
): Promise<{ token: string | null } | { error: string }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (mode !== "off" && trip.status !== "ready") return { error: await fail("shareWhenReady") };
  if (mode === "on" && trip.shareToken) return { token: trip.shareToken };

  const token = mode === "off" ? null : randomBytes(24).toString("base64url");
  // Keep updatedAt: sharing isn't a change to the plan (the page keys background fills on it).
  await db.update(trips).set({ shareToken: token, updatedAt: trip.updatedAt }).where(and(eq(trips.id, trip.id), eq(trips.userId, user.id)));
  refresh();
  return { token };
}

export type GoogleCalendarResult =
  | { ok: true; added: number; updated: number; removed: number }
  | { error: string; reason: "connect" | "api" | "other" };

/**
 * Adds the trip to the owner's Google Calendar, or brings it up to date: its own calendar with
 * every stop and, unless turned off, the booking reminders. No AI. Needs the calendar scope,
 * granted from the Share dialog (`reason: "connect"` when it's missing or has expired).
 */
export async function syncGoogleCalendar(tripId: string, input: { reminders: boolean }): Promise<GoogleCalendarResult> {
  const user = await requireUser(`/trips/${tripId}`);
  const words = await getRequestT();
  const data = await getTripWorkspace(tripId, user.id, words);
  if (!data) return { error: await fail("tripNotFound"), reason: "other" };
  if (data.trip.status !== "ready") return { error: await fail("calendarWhenReady"), reason: "other" };

  try {
    const zone = await tripTimeZone(data.snapshot, data.places);
    const today = todayIn(zone);
    const events = [
      ...stopEvents({ snapshot: data.snapshot, places: data.places, travel: data.travel, zone, words }),
      ...(input.reminders ? bookingReminderEvents({ tripId, rows: data.bookAhead.rows, today, zone, words }) : []),
    ];
    const result = await syncTripCalendar({
      userId: user.id,
      calendarId: data.trip.googleCalendar?.id ?? null,
      title: data.trip.title,
      description: fmt(words.t.trip.calendar.description, { destination: data.trip.destination }),
      zone,
      events,
    });
    await db
      .update(trips)
      .set({ googleCalendarId: result.calendarId, googleSyncedAt: new Date(), updatedAt: new Date(data.trip.updatedAt) })
      .where(and(eq(trips.id, tripId), eq(trips.userId, user.id)));
    refresh();
    return { ok: true, added: result.added, updated: result.updated, removed: result.removed };
  } catch (error) {
    if (error instanceof GoogleCalendarError) return { error: await fail(error.code), reason: error.kind };
    console.error("[gcal] sync failed:", error);
    return { error: await fail("calendarUnreachable"), reason: "other" };
  }
}

/** Deletes the trip's calendar from the owner's Google Calendar. */
export async function removeGoogleCalendar(tripId: string): Promise<{ error?: string; reason?: "connect" | "api" | "other" }> {
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getOwnedTrip(tripId, user.id);
  if (!trip) return { error: await fail("tripNotFound") };
  if (trip.googleCalendarId) {
    try {
      await deleteTripCalendar(user.id, trip.googleCalendarId);
    } catch (error) {
      if (error instanceof GoogleCalendarError) return { error: await fail(error.code), reason: error.kind };
      console.error("[gcal] remove failed:", error);
      return { error: await fail("calendarRetry") };
    }
  }
  await db
    .update(trips)
    .set({ googleCalendarId: null, googleSyncedAt: null, updatedAt: trip.updatedAt })
    .where(and(eq(trips.id, trip.id), eq(trips.userId, user.id)));
  refresh();
  return {};
}
