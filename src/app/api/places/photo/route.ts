import { type NextRequest, NextResponse } from "next/server";

import { getUserId } from "@/lib/auth/session";
import { photoUri } from "@/lib/places/google";

// Swaps a Places photo name for a short-lived image URL, keeping the server key private.
export async function GET(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const name = request.nextUrl.searchParams.get("name") ?? "";
  const width = Math.min(Math.max(Number(request.nextUrl.searchParams.get("w")) || 480, 64), 1600);
  const uri = await photoUri(name, width);
  if (!uri) return new Response(null, { status: 404 });

  return NextResponse.redirect(uri, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=3600" },
  });
}
