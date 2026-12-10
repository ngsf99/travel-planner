"use client";

import { createContext, Fragment, use } from "react";

import { localePath, type Locale } from "./config";
import type { Dictionary } from "./dictionaries";

type I18n = { locale: Locale; t: Dictionary };

// No default: importing a dictionary here would put it in every client bundle.
const I18nContext = createContext<I18n | null>(null);

/** Mounted once in the root layout with the page's language and only that language's strings. */
export function I18nProvider({ locale, t, children }: I18n & { children: React.ReactNode }) {
  return <I18nContext value={{ locale, t }}>{children}</I18nContext>;
}

/** The page's strings and language in a Client Component. `const { t, locale } = useT()`. */
export function useT(): I18n {
  const i18n = use(I18nContext);
  if (!i18n) throw new Error("useT() needs <I18nProvider> above it (the root layout mounts it).");
  return i18n;
}

/** Prefixes an app path for the current language: "/trips" → "/ja/trips" on Japanese pages. */
export function useLocalePath(): (path: string) => string {
  const { locale } = useT();
  return (path) => localePath(locale, path);
}

/**
 * fmt() with React nodes in the placeholders, for sentences with a bold word or a link in them:
 * `<Fmt template={t.x} vars={{ action: <strong>{t.y}</strong> }} />`. The sentence stays whole
 * in the dictionary, so each language can put the parts where its grammar needs them.
 */
export function Fmt({ template, vars }: { template: string; vars: Record<string, React.ReactNode> }) {
  const parts = template.split(/\{(\w+)\}/g);
  return parts.map((part, i) =>
    i % 2 === 0 ? part : <Fragment key={i}>{part in vars ? vars[part] : `{${part}}`}</Fragment>,
  );
}
