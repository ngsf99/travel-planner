import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  type Locale,
  isLocale,
  localePath,
  matchAcceptLanguage,
  stripLocale,
} from "@/i18n/config";

/** App paths (without a locale) that need a session cookie. */
const PROTECTED = /^\/(trips|profile)(\/|$)/;

/**
 * Two jobs, no DB calls:
 *
 * 1. Language. Every page lives under app/[lang]. English is served without a prefix (`/trips` is
 *    rewritten to `/en/trips`); other languages keep theirs (`/ja/trips`). A prefixed URL saves its
 *    language in the `locale` cookie; an unprefixed one follows the cookie, else the browser's
 *    Accept-Language, and redirects to the prefixed URL when that isn't English. So a plain
 *    `/trips/…` link or redirect anywhere in the app still lands in the traveler's language.
 * 2. An optimistic auth check: is there a session cookie at all? Pages, actions and route
 *    handlers still verify the session via src/lib/auth/session.ts.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { locale: prefixed, path } = stripLocale(pathname);
  const saved = request.cookies.get(LOCALE_COOKIE)?.value;

  // English has no prefix: /en/trips → /trips.
  if (prefixed === DEFAULT_LOCALE) {
    return withLocale(NextResponse.redirect(new URL(path + search, request.url)), DEFAULT_LOCALE, saved);
  }

  const locale: Locale =
    prefixed ?? (isLocale(saved) ? saved : (matchAcceptLanguage(request.headers.get("accept-language")) ?? DEFAULT_LOCALE));

  if (PROTECTED.test(path) && !getSessionCookie(request)) {
    const url = new URL(localePath(locale, "/sign-in"), request.url);
    url.searchParams.set("next", path + search);
    return prefixed ? withLocale(NextResponse.redirect(url), locale, saved) : NextResponse.redirect(url);
  }

  if (prefixed) return withLocale(NextResponse.next(), locale, saved);

  // Only a prefixed URL (or the switcher) saves the language; a guess from the browser doesn't.
  if (locale !== DEFAULT_LOCALE) return NextResponse.redirect(new URL(localePath(locale, path) + search, request.url));
  return NextResponse.rewrite(new URL(`/${DEFAULT_LOCALE}${path === "/" ? "" : path}${search}`, request.url));
}

/** Saves the language of a prefixed URL, so plain links followed from it stay in that language. */
function withLocale(response: NextResponse, locale: Locale, saved: string | undefined) {
  if (saved !== locale) {
    response.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax" });
  }
  return response;
}

export const config = {
  // Pages only: not API routes, Next's own files, or files with an extension (favicon.ico,
  // idea photos, /share/<token>/calendar.ics).
  matcher: ["/((?!api/|_next/|.*\\.[^/]+$).*)"],
};
