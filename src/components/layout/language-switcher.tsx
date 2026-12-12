"use client";

import { Languages } from "lucide-react";

import { useT } from "@/i18n/client";
import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  localePath,
  stripLocale,
} from "@/i18n/config";

/**
 * Saves the language and reloads the same page in it. A full load, not a client navigation:
 * the root layout (and with it <html lang> and the strings) changes, and switching is rare.
 */
function switchTo(next: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  const { path } = stripLocale(window.location.pathname);
  window.location.assign(localePath(next, path) + window.location.search + window.location.hash);
}

/**
 * Picks the app's language. A native <select>, so it works the same with two languages or
 * ten. `row` is a rail row showing the current language; `icon` a round button for top bars,
 * with the select laid invisibly over it; `field` a visible select for forms.
 */
export function LanguageSwitcher({ variant = "icon" }: { variant?: "icon" | "row" | "field" }) {
  const { t, locale } = useT();

  const options = LOCALES.map((code) => (
    <option key={code} value={code} lang={code}>
      {LOCALE_NAMES[code]}
    </option>
  ));
  const onChange = (event: React.ChangeEvent<HTMLSelectElement>) => switchTo(event.target.value as Locale);

  if (variant === "field") {
    return (
      <select
        id="language"
        value={locale}
        onChange={onChange}
        // Not part of the surrounding form: it saves itself and shouldn't mark the form edited.
        onInput={(event) => event.stopPropagation()}
        className="input"
      >
        {options}
      </select>
    );
  }

  const overlay = (
    <select
      aria-label={t.language.label}
      value={locale}
      onChange={onChange}
      className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
    >
      {options}
    </select>
  );
  const focusRing = "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)";

  return variant === "row" ? (
    <div title={t.language.label} className={`nav-item relative w-full rail-mini:justify-center rail-mini:px-0 ${focusRing}`}>
      <Languages className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate rail-mini:sr-only" lang={locale}>
        {LOCALE_NAMES[locale]}
      </span>
      {overlay}
    </div>
  ) : (
    <div title={t.language.label} className={`btn btn-ghost btn-icon relative ${focusRing}`}>
      <Languages className="size-4" aria-hidden />
      {overlay}
    </div>
  );
}
