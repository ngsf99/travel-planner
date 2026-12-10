import { getRequestT } from "@/i18n/server";
import { getUserId } from "@/lib/auth/session";
import { budgetCsv } from "@/lib/budget/export";
import { getTripWorkspace } from "@/lib/trips/queries";

/** The trip's budget, bookings and spending as a spreadsheet download (owner only). */
export async function GET(_request: Request, ctx: RouteContext<"/api/trips/[id]/budget.csv">) {
  const userId = await getUserId();
  if (!userId) return Response.json({ error: (await getRequestT()).t.errors.signIn }, { status: 401 });
  const { id } = await ctx.params;
  const words = await getRequestT();
  const data = await getTripWorkspace(id, userId, words);
  if (!data) return Response.json({ error: words.t.errors.tripNotFound }, { status: 404 });

  const csv = budgetCsv({
    title: data.trip.title,
    destination: data.trip.destination,
    startDate: data.trip.startDate,
    endDate: data.trip.endDate,
    budget: data.budget,
    spending: data.spending,
    snapshot: data.snapshot,
    t: words.t,
  });
  const slug = data.trip.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trip";
  // ASCII name for old clients, the real title (Japanese too) for the rest.
  const utf8Name = encodeURIComponent(`${data.trip.title} budget.csv`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-budget.csv"; filename*=UTF-8''${utf8Name}`,
      "Cache-Control": "private, no-store",
    },
  });
}
