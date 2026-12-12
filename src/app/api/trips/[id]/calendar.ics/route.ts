import { getRequestT } from "@/i18n/server";
import { getUserId } from "@/lib/auth/session";
import { bookingReminderEvents, stopEvents, todayIn, toIcs } from "@/lib/calendar/ics";
import { icsResponse, tripTimeZone } from "@/lib/calendar/trip";
import { getTripWorkspace } from "@/lib/trips/queries";

/**
 * The trip as a calendar file (owner only): one event per stop, plus the book-ahead deadlines
 * unless `?reminders=0`. No AI.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/trips/[id]/calendar.ics">) {
  const userId = await getUserId();
  if (!userId) return Response.json({ error: (await getRequestT()).t.errors.signIn }, { status: 401 });
  const { id } = await ctx.params;
  const words = await getRequestT();
  const data = await getTripWorkspace(id, userId, words);
  if (!data) return Response.json({ error: words.t.errors.tripNotFound }, { status: 404 });
  if (data.trip.status !== "ready") return Response.json({ error: words.t.errors.planNotReady }, { status: 409 });

  const zone = await tripTimeZone(data.snapshot, data.places);
  const now = new Date();
  const reminders = new URL(request.url).searchParams.get("reminders") !== "0";
  const events = [
    ...stopEvents({ snapshot: data.snapshot, places: data.places, travel: data.travel, zone, words }),
    ...(reminders
      ? bookingReminderEvents({ tripId: data.trip.id, rows: data.bookAhead.rows, today: todayIn(zone, now), zone, words })
      : []),
  ];
  return icsResponse(toIcs({ name: data.trip.title, zone, events, now }), data.trip.title);
}
