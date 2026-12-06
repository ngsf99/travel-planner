import { stopEvents, toIcs } from "@/lib/calendar/ics";
import { icsResponse, tripTimeZone } from "@/lib/calendar/trip";
import { getSharedTrip } from "@/lib/trips/queries";

/**
 * A shared trip's stops as a calendar file, no sign-in: download it, or subscribe to this URL so
 * the calendar follows changes to the plan. Booking reminders stay with the owner's export.
 */
export async function GET(_request: Request, ctx: RouteContext<"/share/[token]/calendar.ics">) {
  const { token } = await ctx.params;
  const data = await getSharedTrip(token);
  if (!data) return new Response("This link isn't shared any more.", { status: 404 });

  const zone = await tripTimeZone(data.snapshot, data.places);
  const events = stopEvents({ snapshot: data.snapshot, places: data.places, travel: data.travel, zone });
  return icsResponse(toIcs({ name: data.trip.title, zone, events, now: new Date() }), data.trip.title, {
    "X-Robots-Tag": "noindex",
  });
}
