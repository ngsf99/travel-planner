import "server-only";

import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { account } from "@/db/schema";
import { auth } from "@/lib/auth";

import type { CalendarEvent, When } from "./ics";

/**
 * Lets the app create its own calendars and manage the events on them, and nothing else: it
 * can't see or change the traveler's other calendars.
 */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

const API = "https://www.googleapis.com/calendar/v3";

/** "connect": no calendar permission yet, or it expired; "api": the Calendar API isn't enabled; "other". */
export class GoogleCalendarError extends Error {
  constructor(
    readonly kind: "connect" | "api" | "other",
    message: string,
  ) {
    super(message);
  }
}

/** The user's Google account row, if it has granted the calendar scope (with a refresh token). */
async function calendarAccount(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: account.id, scope: account.scope, refreshToken: account.refreshToken })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "google")))
    .limit(1);
  return row?.refreshToken && row.scope?.split(/[\s,]+/).includes(CALENDAR_SCOPE) ? row.id : null;
}

/** True when the signed-in user's Google account has granted the calendar scope. */
export async function hasCalendarAccess(userId: string): Promise<boolean> {
  return (await calendarAccount(userId)) !== null;
}

/** A fresh access token (Better Auth refreshes it when it has expired). */
async function accessToken(userId: string): Promise<string> {
  const accountId = await calendarAccount(userId);
  if (!accountId) throw new GoogleCalendarError("connect", "Connect Google Calendar first.");
  try {
    const { accessToken } = await auth.api.getAccessToken({ body: { accountId, userId }, headers: await headers() });
    if (!accessToken) throw new Error("no access token");
    return accessToken;
  } catch (error) {
    // Usually an expired or revoked refresh token (Google expires them after 7 days while the
    // OAuth app is in Testing).
    console.warn("[gcal] token refresh failed:", error);
    throw new GoogleCalendarError("connect", "Google Calendar access has expired. Connect it again.");
  }
}

type ApiError = { error?: { code?: number; message?: string; errors?: { reason?: string }[]; status?: string } };

async function call<T>(token: string, method: string, path: string, body?: unknown, attempt = 0): Promise<T | null> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 204) return null;
  if (response.ok) return (await response.json()) as T;

  const data = (await response.json().catch(() => ({}))) as ApiError;
  const reason = data.error?.errors?.[0]?.reason ?? data.error?.status ?? "";
  if ((response.status === 429 || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") && attempt < 3) {
    await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
    return call(token, method, path, body, attempt + 1);
  }
  if (response.status === 404 || response.status === 410) throw new NotFound();
  if (response.status === 409) throw new Conflict();
  console.warn(`[gcal] ${method} ${path} failed (${response.status} ${reason}): ${data.error?.message}`);
  if (response.status === 401 || reason === "insufficientPermissions" || reason === "ACCESS_TOKEN_SCOPE_INSUFFICIENT") {
    throw new GoogleCalendarError("connect", "Google Calendar access was removed. Connect it again.");
  }
  if (reason === "accessNotConfigured" || reason === "SERVICE_DISABLED") {
    throw new GoogleCalendarError(
      "api",
      "The Google Calendar API isn't enabled for this app's Google Cloud project. Enable it, then try again.",
    );
  }
  throw new GoogleCalendarError("other", "Google Calendar didn't accept the changes. Try again in a minute.");
}

class NotFound extends Error {}
class Conflict extends Error {}

/** Google event ids allow only a-v and 0-9: a hash of the stable .ics UID keeps them stable too. */
export function googleEventId(uid: string): string {
  return `tp${createHash("sha256").update(uid).digest("hex").slice(0, 40)}`;
}

function when(value: When, calendarZone: string) {
  if (!("time" in value)) return { date: value.date };
  return { dateTime: `${value.date}T${value.time}:00`, timeZone: value.zone ?? calendarZone };
}

function eventBody(event: CalendarEvent, calendarZone: string) {
  return {
    id: googleEventId(event.uid),
    status: "confirmed",
    summary: event.summary,
    description: event.description,
    location: event.location,
    start: when(event.start, calendarZone),
    end: when(event.end, calendarZone),
    transparency: event.free ? "transparent" : "opaque",
    reminders:
      event.alarmMinutes !== undefined
        ? { useDefault: false, overrides: [{ method: "popup", minutes: event.alarmMinutes }] }
        : { useDefault: false },
    extendedProperties: { private: { travelPlanner: "1" } },
  };
}

type ApiCalendar = { id: string; timeZone?: string };
type ApiEvent = { id: string; status?: string; extendedProperties?: { private?: Record<string, string> } };

/** The trip's calendar, made if it doesn't exist (any more). */
async function ensureCalendar(
  token: string,
  existingId: string | null,
  input: { title: string; destination: string; zone: string | null },
): Promise<ApiCalendar> {
  if (existingId) {
    try {
      const found = await call<ApiCalendar>(token, "GET", `/calendars/${encodeURIComponent(existingId)}`);
      if (found) return found;
    } catch (error) {
      if (!(error instanceof NotFound)) throw error;
      // Deleted in Google Calendar: make a new one.
    }
  }
  const created = await call<ApiCalendar>(token, "POST", "/calendars", {
    summary: input.title,
    description: `${input.destination}. Planned in Travel Planner; changes made here are replaced the next time the trip is updated.`,
    ...(input.zone ? { timeZone: input.zone } : {}),
  });
  if (!created) throw new GoogleCalendarError("other", "Couldn't create the calendar.");
  return created;
}

async function listEvents(token: string, calendarId: string): Promise<ApiEvent[]> {
  const events: ApiEvent[] = [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({
      showDeleted: "true",
      maxResults: "2500",
      fields: "items(id,status,extendedProperties),nextPageToken",
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await call<{ items?: ApiEvent[]; nextPageToken?: string }>(
      token,
      "GET",
      `/calendars/${encodeURIComponent(calendarId)}/events?${query}`,
    );
    events.push(...(page?.items ?? []));
    pageToken = page?.nextPageToken;
  } while (pageToken);
  return events;
}

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(run));
}

/**
 * Brings the trip's own Google calendar in line with the plan: creates the calendar the first
 * time, adds or updates every event (same ids each time, so nothing is duplicated, and events
 * deleted in Google come back), and removes the app's events that are no longer in the plan.
 * Events the traveler added to that calendar themselves are left alone.
 */
export async function syncTripCalendar(input: {
  userId: string;
  calendarId: string | null;
  title: string;
  destination: string;
  zone: string | null;
  events: CalendarEvent[];
}): Promise<{ calendarId: string; added: number; updated: number; removed: number }> {
  const token = await accessToken(input.userId);
  const calendar = await ensureCalendar(token, input.calendarId, input);
  const calendarZone = input.zone ?? calendar.timeZone ?? "UTC";
  const base = `/calendars/${encodeURIComponent(calendar.id)}/events`;

  const existing = new Map((await listEvents(token, calendar.id)).map((e) => [e.id, e]));
  const wanted = input.events.map((event) => eventBody(event, calendarZone));
  const wantedIds = new Set(wanted.map((e) => e.id));
  let added = 0;
  let updated = 0;

  await inBatches(wanted, 4, async (body) => {
    const current = existing.get(body.id);
    if (current) {
      // A full update also brings back an event that was deleted in Google Calendar.
      await call(token, "PUT", `${base}/${body.id}`, body);
      updated++;
    } else {
      try {
        await call(token, "POST", base, body);
      } catch (error) {
        // The id is still taken by an event Google no longer lists: update that one instead.
        if (!(error instanceof Conflict)) throw error;
        await call(token, "PUT", `${base}/${body.id}`, body);
      }
      added++;
    }
  });

  const stale = [...existing.values()].filter(
    (e) => e.status !== "cancelled" && !wantedIds.has(e.id) && e.extendedProperties?.private?.travelPlanner === "1",
  );
  await inBatches(stale, 4, async (event) => {
    try {
      await call(token, "DELETE", `${base}/${event.id}`);
    } catch (error) {
      if (!(error instanceof NotFound)) throw error;
    }
  });

  return { calendarId: calendar.id, added, updated, removed: stale.length };
}

/** Deletes the trip's calendar from Google Calendar (already gone is fine). */
export async function deleteTripCalendar(userId: string, calendarId: string): Promise<void> {
  const token = await accessToken(userId);
  try {
    await call(token, "DELETE", `/calendars/${encodeURIComponent(calendarId)}`);
  } catch (error) {
    if (!(error instanceof NotFound)) throw error;
  }
}
