// Filling in dictionary strings. Client-safe and pure. Dictionaries hold plain data only (no
// functions), so the same strings can be handed from a server component to the client.

import { INTL_LOCALE, type Locale } from "./config";

export type Vars = Record<string, string | number>;

/** A string that changes with a count. Japanese gives both forms the same text. */
export type Plural = { one: string; other: string };

/** "Hello {name}" + { name: "Ana" } → "Hello Ana". Unknown placeholders are left as they are. */
export function fmt(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

const pluralRules = new Map<Locale, Intl.PluralRules>();

/** Picks the form for `count` and fills in `{count}` plus any other vars. */
export function plural(locale: Locale, forms: Plural, count: number, vars: Vars = {}): string {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(INTL_LOCALE[locale]);
    pluralRules.set(locale, rules);
  }
  const form = rules.select(count) === "one" ? forms.one : forms.other;
  return fmt(form, { count, ...vars });
}
