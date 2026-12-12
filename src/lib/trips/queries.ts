import "server-only";

import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import {
  activities,
  chatMessages,
  places,
  travelerProfiles,
  tripBookings,
  tripDays,
  tripExpenses,
  trips,
} from "@/db/schema";
import type { TripForPrompt } from "@/lib/ai/prompts";
import { cachedCosts, costTexts } from "@/lib/budget/costs";
import { bookAheadKey } from "@/lib/book-ahead/fill";
import { bookAheadRows } from "@/lib/book-ahead/list";
import { extrasKeys, extrasStale } from "@/lib/budget/extras";
import { stopRequests, stopsKey } from "@/lib/budget/stops";
import { ratesFrom } from "@/lib/budget/rates";
import type { BudgetWords } from "@/lib/budget/labels";
import { summarizeSpending, tripPeople } from "@/lib/budget/spending";
import { mainCurrency, summarizeBudget } from "@/lib/budget/summary";
import { hoursMissing } from "@/lib/hours/check";
import { cachedVideos, videoPlaceIds, videosConfigured } from "@/lib/videos/youtube";
import { cachedLegs, legPairs, transitUnavailable } from "@/lib/routes/legs";

import {
  type Booking,
  type ChatMessageView,
  type Expense,
  EMPTY_PROFILE,
  type ItinerarySnapshot,
  type Money,
  type PlaceInfo,
  type SnapshotDay,
  type TravelerProfile,
  type TripMeta,
} from "./types";

// Data access layer: every read takes the user id and checks ownership here, close to the data.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export type TripRow = typeof trips.$inferSelect;

export async function listTrips(userId: string) {
  const rows = await db
    .select({
      id: trips.id,
      title: trips.title,
      destination: trips.destination,
      startDate: trips.startDate,
      endDate: trips.endDate,
      travelers: trips.travelers,
      status: trips.status,
    })
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(desc(trips.startDate));
  if (rows.length === 0) return [];

  // Cover photo = the first stop (by day, then position) that has a Places photo.
  const photos = await db
    .select({ tripId: activities.tripId, photoName: places.photoName })
    .from(activities)
    .innerJoin(places, eq(activities.placeId, places.id))
    .innerJoin(tripDays, eq(activities.dayId, tripDays.id))
    .where(and(inArray(activities.tripId, rows.map((r) => r.id)), isNotNull(places.photoName)))
    .orderBy(asc(tripDays.dayNumber), asc(activities.position));
  const coverByTrip = new Map<string, string>();
  for (const photo of photos) {
    if (photo.photoName && !coverByTrip.has(photo.tripId)) coverByTrip.set(photo.tripId, photo.photoName);
  }

  return rows.map((row) => ({ ...row, coverPhoto: coverByTrip.get(row.id) ?? null }));
}

export type TripListItem = Awaited<ReturnType<typeof listTrips>>[number];

/** What the trips page shows for a planned, upcoming trip beyond its name and dates. */
export type TripOverview = TripListItem & {
  summary: string | null;
  children: number;
  /** The estimate for everyone, and the traveler's budget in the same currency if there is one. */
  money: { total: Money; currency: string; target: number | null } | null;
  /** Things to book ahead: still open, how many of those are late, the next deadline, and how many are done. */
  toBook: { open: number; late: number; nextBy: string | null; booked: number } | null;
};

/**
 * The trips page's list. Upcoming planned trips also get their estimate and what's left to
 * book, from the same cache-only calculation the trip page uses (no AI or Google calls). A
 * trip whose extras can't be worked out still shows, just without them.
 */
export async function listTripOverviews(userId: string): Promise<TripOverview[]> {
  const [list, rows, profile] = await Promise.all([
    listTrips(userId),
    db.select().from(trips).where(eq(trips.userId, userId)),
    getProfile(userId),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const today = new Date().toISOString().slice(0, 10);

  return Promise.all(
    list.map(async (item): Promise<TripOverview> => {
      const row = byId.get(item.id);
      const base = { ...item, summary: row?.summary ?? null, children: row?.childAges.length ?? 0, money: null, toBook: null };
      if (!row || row.status !== "ready" || row.endDate < today) return base;
      try {
        const snapshot = await loadSnapshot(row);
        const { budget } = await tripBudget(row, profile, snapshot);
        const advice = bookAheadRows({
          bookAhead: row.bookAhead,
          snapshot,
          places: {},
          extras: budget.extras,
          booked: new Set(budget.payments.items.map((i) => i.itemKey)),
          destination: row.destination,
          today,
        }).filter((r) => !r.dismissed);
        const open = advice.filter((r) => r.status !== "booked");
        return {
          ...base,
          money:
            budget.currency && budget.total.max > 0
              ? { total: budget.total, currency: budget.currency, target: budget.target?.inTripCurrency ?? null }
              : null,
          toBook: row.bookAhead
            ? {
                open: open.length,
                late: open.filter((r) => r.status === "late").length,
                nextBy: open[0]?.bookBy ?? null,
                booked: advice.length - open.length,
              }
            : null,
        };
      } catch (error) {
        console.warn(`[trips] couldn't work out the overview for ${row.id}`, error);
        return base;
      }
    }),
  );
}

/**
 * The trips shown in the side rail: names and status only, in the same order as the trips
 * page. Memoized per request, because the rail and the phone menu both render it.
 */
export const listTripLinks = cache(async (userId: string) =>
  db
    .select({ id: trips.id, title: trips.title, destination: trips.destination, status: trips.status })
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(desc(trips.startDate)),
);

export type TripLink = Awaited<ReturnType<typeof listTripLinks>>[number];

export async function getOwnedTrip(tripId: string, userId: string): Promise<TripRow | null> {
  if (!isUuid(tripId)) return null;
  const [row] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Rebuilds the editable snapshot from rows. Callers must already have checked ownership. */
export async function loadSnapshot(trip: Pick<TripRow, "id" | "summary">): Promise<ItinerarySnapshot> {
  const [dayRows, activityRows] = await Promise.all([
    db.select().from(tripDays).where(eq(tripDays.tripId, trip.id)).orderBy(asc(tripDays.dayNumber)),
    db.select().from(activities).where(eq(activities.tripId, trip.id)).orderBy(asc(activities.position)),
  ]);

  const days: SnapshotDay[] = dayRows.map((d) => ({
    dayNumber: d.dayNumber,
    date: d.date,
    title: d.title,
    summary: d.summary,
    activities: [],
  }));
  const byDayId = new Map(dayRows.map((d, i) => [d.id, days[i]]));
  for (const a of activityRows) {
    byDayId.get(a.dayId)?.activities.push({
      id: a.id,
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
    });
  }
  return { summary: trip.summary, days };
}

export async function loadPlaces(snapshot: ItinerarySnapshot): Promise<Record<string, PlaceInfo>> {
  const ids = [
    ...new Set(snapshot.days.flatMap((d) => d.activities.map((a) => a.placeId)).filter((id) => id !== null)),
  ];
  if (ids.length === 0) return {};
  const rows = await db.select().from(places).where(inArray(places.id, ids));
  return Object.fromEntries(
    rows.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        photoName: p.photoName,
        googleMapsUri: p.googleMapsUri,
        rating: p.rating,
        openingHours: p.openingHours,
        openingPeriods: p.openingPeriods,
        timeZone: p.timeZone,
      },
    ]),
  );
}

async function loadChat(tripId: string): Promise<ChatMessageView[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.tripId, tripId))
    .orderBy(asc(chatMessages.createdAt));

  // Only the most recent change can be undone (undo restores the snapshot taken before it).
  const lastChange = rows.findLast((m) => m.role === "assistant" && m.changeCount > 0);
  return rows.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    changeCount: m.changeCount,
    undone: m.undone,
    canUndo: m.id === lastChange?.id && !m.undone && m.versionId !== null,
    createdAt: m.createdAt.toISOString(),
  }));
}

/** Recent turns as plain text, for Claude's conversation context. */
export async function loadChatHistory(tripId: string, limit = 20) {
  const rows = await db
    .select({ role: chatMessages.role, content: chatMessages.content })
    .from(chatMessages)
    .where(eq(chatMessages.tripId, tripId))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse();
}

export async function getProfile(userId: string): Promise<TravelerProfile> {
  const [row] = await db
    .select({ preferences: travelerProfiles.preferences })
    .from(travelerProfiles)
    .where(eq(travelerProfiles.userId, userId))
    .limit(1);
  return { ...EMPTY_PROFILE, ...row?.preferences };
}

export function toTripMeta(row: TripRow): TripMeta {
  return {
    id: row.id,
    title: row.title,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    travelers: row.travelers,
    budget: row.budget,
    status: row.status,
    centerLat: row.centerLat,
    centerLng: row.centerLng,
    weather:
      row.weather && row.weather.startDate === row.startDate && row.weather.endDate === row.endDate
        ? row.weather
        : null,
    shareToken: row.shareToken,
    googleCalendar: row.googleCalendarId
      ? { id: row.googleCalendarId, syncedAt: row.googleSyncedAt?.toISOString() ?? null }
      : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPromptTrip(row: TripRow): TripForPrompt {
  return {
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    travelers: row.travelers,
    budget: row.budget,
    brief: row.brief,
    language: row.language,
  };
}

/**
 * The trip's budget and spending as the page shows them (and the trip assistant reads them),
 * from the caches only: nothing here calls Claude or Google.
 */
export async function tripBudget(
  trip: TripRow,
  profile: TravelerProfile,
  snapshot: ItinerarySnapshot,
  /** The page's language for labels and default names; English (for prompts) when left out. */
  words?: BudgetWords,
) {
  const costs = await cachedCosts(trip.destination, costTexts(snapshot));
  const currency = mainCurrency(costs.parsed.values(), trip.extraCosts);
  const ready = trip.status === "ready";
  const extrasPending = ready && extrasStale(trip.extraCosts, extrasKeys(trip, profile, snapshot));
  // Stop guesses need every cost note read first, to know which stops have no usable price.
  const requests = costs.missing.length === 0 ? stopRequests(snapshot, costs.parsed, trip.childAges) : [];
  const stopsPending =
    ready && requests.length > 0 && trip.extraCosts?.stopEstimates?.key !== stopsKey(trip, requests);
  const people = tripPeople(trip.travelers, trip.childAges, trip.travelerNames, words);
  const [bookings, expenses, rates] = await Promise.all([
    loadBookings(trip.id),
    loadExpenses(trip.id),
    currency ? ratesFrom(currency) : null,
  ]);
  const budget = summarizeBudget({
    snapshot,
    parsed: costs.parsed,
    pending: costs.missing.length,
    travelers: trip.travelers,
    childAges: trip.childAges,
    currency,
    rates,
    homeCurrency: profile.homeCurrency,
    cardFeePercent: Number(profile.cardFeePercent) || 0,
    target:
      trip.budgetAmount !== null && trip.budgetCurrency ? { amount: trip.budgetAmount, currency: trip.budgetCurrency } : null,
    extras: trip.extraCosts,
    extrasPending,
    stopsPending,
    bookings,
    // Server date, after the session and DB reads (fine under Cache Components).
    today: new Date().toISOString().slice(0, 10),
    words,
  });
  const spending = summarizeSpending({
    budget,
    expenses,
    people,
    rates,
    stopCategories: Object.fromEntries(snapshot.days.flatMap((d) => d.activities.map((a) => [a.id, a.category]))),
    limits: trip.extraCosts?.limits ?? {},
  });
  return { budget, spending, people };
}

export async function getTripWorkspace(tripId: string, userId: string, words?: BudgetWords) {
  const trip = await getOwnedTrip(tripId, userId);
  if (!trip) return null;
  const [snapshot, messages, profile] = await Promise.all([loadSnapshot(trip), loadChat(trip.id), getProfile(userId)]);
  const placesById = await loadPlaces(snapshot);
  const pairs = legPairs(snapshot, placesById);
  const [travel, { budget, spending, people }, videos] = await Promise.all([
    cachedLegs(pairs),
    tripBudget(trip, profile, snapshot, words),
    cachedVideos(videosConfigured() ? videoPlaceIds(snapshot) : [], trip.language),
  ]);
  // Past trips keep the videos they have but don't search for more.
  const tripOver = trip.endDate < new Date().toISOString().slice(0, 10);
  return {
    trip: toTripMeta(trip),
    statusMessage: trip.statusMessage,
    snapshot,
    places: placesById,
    messages,
    travel: travel.legs,
    travelMissing: travel.missing,
    /** Places whose opening hours still need fetching (cached before hours were kept). */
    hoursMissing: hoursMissing(snapshot, placesById).length,
    /** Short YouTube videos per place id, for the stop cards. */
    videos: videos.videos,
    /** Places still to search YouTube for (none once the trip is over). */
    videosMissing: tripOver ? 0 : videos.missing.length,
    /** True for trips in Japan, where Google's API has no train or bus routes. */
    noTransitData: pairs.some(transitUnavailable),
    budget,
    spending,
    people,
    bookAhead: {
      rows: bookAheadRows({
        bookAhead: trip.bookAhead,
        snapshot,
        places: placesById,
        extras: budget.extras,
        booked: new Set(budget.payments.items.map((i) => i.itemKey)),
        destination: trip.destination,
        today: new Date().toISOString().slice(0, 10),
      }),
      /** True while the advice needs (re-)working out. */
      pending: trip.status === "ready" && trip.bookAhead?.key !== bookAheadKey(trip, snapshot),
    },
    homeCurrency: profile.homeCurrency,
    /** Which profile fields the budget is missing, to point the traveler there. */
    profileGaps: { homeAirport: !profile.homeAirport, passport: !profile.passport, cardFee: profile.cardFeePercent === "" },
  };
}

/** The traveler's bookings for a trip, as the budget uses them. */
export async function loadBookings(tripId: string): Promise<Booking[]> {
  const rows = await db.select().from(tripBookings).where(eq(tripBookings.tripId, tripId));
  return rows.map((row) => ({
    itemKey: row.itemKey,
    label: row.label,
    basis: { amount: { min: row.amount, max: row.amount }, currency: row.currency, per: row.per, unit: row.unit },
    paidStatus: row.paidStatus,
    paidAmount: row.paidAmount,
    dueDate: row.dueDate,
    payAt: row.payAt,
    method: row.method,
    paidBy: row.paidBy,
    confirmation: row.confirmation ?? "",
    notes: row.notes ?? "",
  }));
}

/** Money logged as spent on a trip, newest first. */
export async function loadExpenses(tripId: string): Promise<Expense[]> {
  const rows = await db
    .select()
    .from(tripExpenses)
    .where(eq(tripExpenses.tripId, tripId))
    .orderBy(desc(tripExpenses.dayNumber), desc(tripExpenses.createdAt));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    dayNumber: row.dayNumber,
    label: row.label,
    category: row.category,
    amount: row.amount,
    currency: row.currency,
    activityId: row.activityId,
    paidBy: row.paidBy,
    shares: row.shares,
    method: row.method,
    note: row.note ?? "",
  }));
}

/** Share tokens are 32 URL-safe characters (24 random bytes). */
export const isShareToken = (value: string) => /^[A-Za-z0-9_-]{32}$/.test(value);

/**
 * A trip opened through its read-only share link, with no sign-in: the plan, its places and the
 * cached travel times only. Never the budget, bookings, spending, chat, names or the traveler's
 * own notes. Null if the token is unknown, sharing was stopped or the plan isn't ready.
 */
export async function getSharedTrip(token: string) {
  if (!isShareToken(token)) return null;
  const [trip] = await db.select().from(trips).where(eq(trips.shareToken, token)).limit(1);
  if (!trip || trip.status !== "ready") return null;
  const snapshot = await loadSnapshot(trip);
  const placesById = await loadPlaces(snapshot);
  const travel = await cachedLegs(legPairs(snapshot, placesById));
  return {
    trip: {
      id: trip.id,
      title: trip.title,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      travelers: trip.travelers,
    },
    snapshot,
    places: placesById,
    travel: travel.legs,
  };
}
