// The current language on the server.
import "server-only";

import { cookies } from "next/headers";
import { lang } from "next/root-params";

import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "./config";
import { DICTIONARIES, type Dictionary } from "./dictionaries";

/**
 * The page's language, from the `[lang]` segment. Server Components only (root params aren't
 * available in Server Actions or Route Handlers: use getRequestLocale there). Static: it
 * doesn't make the page dynamic.
 */
export async function getLocale(): Promise<Locale> {
  const value = await lang();
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** The page's strings and language. `const { t, locale } = await getT()`. */
export async function getT(): Promise<{ t: Dictionary; locale: Locale }> {
  const locale = await getLocale();
  return { t: DICTIONARIES[locale], locale };
}

/**
 * For Server Actions and Route Handlers: the traveler's language from the cookie the proxy
 * keeps in step with the URL. Reads the request.
 */
export async function getRequestLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** getT() for Server Actions and Route Handlers (the language comes from the cookie). */
export async function getRequestT(): Promise<{ t: Dictionary; locale: Locale }> {
  const locale = await getRequestLocale();
  return { t: DICTIONARIES[locale], locale };
}
