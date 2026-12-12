import { and, eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";

import { db } from "@/db";
import { trips } from "@/db/schema";
import { getUserId } from "@/lib/auth/session";
import { isUuid } from "@/lib/trips/queries";

/** Most trips the watcher asks about at once. */
const MAX_IDS = 20;

// The status of a few of the traveler's trips, so the app can say when planning finishes.
export async function GET(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").filter(isUuid).slice(0, MAX_IDS);
  if (ids.length === 0) return Response.json({ trips: [] });

  const rows = await db
    .select({ id: trips.id, title: trips.title, destination: trips.destination, status: trips.status })
    .from(trips)
    .where(and(eq(trips.userId, userId), inArray(trips.id, ids)));

  return Response.json({ trips: rows }, { headers: { "Cache-Control": "no-store" } });
}
