import { getUserId } from "@/lib/auth/session";
import { usageReport } from "@/lib/usage/track";

// Today's call counts for the usage meter. Counting only: nothing is blocked.
export async function GET() {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  return Response.json(await usageReport(userId), { headers: { "Cache-Control": "no-store" } });
}
