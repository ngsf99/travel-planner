// Server-side session access for Server Components, Server Actions and Route Handlers.
// Kept apart from ./index.ts because the Better Auth CLI loads that file outside Next.
import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { localePath } from "@/i18n/config";
import { getRequestLocale } from "@/i18n/server";

import { auth } from "./index";

/** Current session or null. Uses the 5-minute cookie cache; memoized per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/**
 * The real gate for pages and Server Actions (proxy.ts only checks that a cookie exists).
 * Reads the request, so callers must render inside a <Suspense> boundary.
 */
export async function requireUser(returnTo: string) {
  const session = await getSession();
  if (!session) redirect(localePath(await getRequestLocale(), `/sign-in?next=${encodeURIComponent(returnTo)}`));
  return session.user;
}

/** For Route Handlers: the signed-in user's id, or null (respond 401). */
export async function getUserId(): Promise<string | null> {
  const session = await getSession();
  return session?.user.id ?? null;
}
