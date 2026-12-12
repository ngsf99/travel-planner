// Languages the app is offered in. Client-safe (used by proxy.ts, server and client code).
// To add one: add it here, add src/i18n/dictionaries/<code>.ts, and register it in dictionaries/index.ts.

export const LOCALES = ["en", "ja"] as const;
export type Locale = (typeof LOCALES)[number];

/** Served without a URL prefix (`/trips`); every other locale gets one (`/ja/trips`). */
export const DEFAULT_LOCALE: Locale = "en";

/** The traveler's choice, set by the language switcher and by visiting a prefixed URL. */
export const LOCALE_COOKIE = "locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language's own name, shown in the switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", ja: "日本語" };

/**
 * The BCP 47 tag for Intl formatting. English stays en-GB (day before month, 24-hour), which
 * is what the app has always shown.
 */
export const INTL_LOCALE: Record<Locale, string> = { en: "en-GB", ja: "ja-JP" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Splits a visible URL path into its locale and the path without the prefix. */
export function stripLocale(pathname: string): { locale: Locale | null; path: string } {
  const first = pathname.split("/")[1];
  if (!isLocale(first)) return { locale: null, path: pathname };
  const rest = pathname.slice(first.length + 1);
  return { locale: first, path: rest === "" ? "/" : rest };
}

/** "/trips" in English, "/ja/trips" in Japanese. `path` is an app path starting with "/". */
export function localePath(locale: Locale, path: string): string {
  if (locale === DEFAULT_LOCALE) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/** The best supported language in an Accept-Language header, or null. */
export function matchAcceptLanguage(header: string | null): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    const primary = tag.split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return null;
}
