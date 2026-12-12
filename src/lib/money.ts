// Money formatting shared by server and client. A fixed tag per locale ("en", "ja-JP") keeps
// server and browser output identical. The locale defaults to English, as for prompts.

import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import type { Money } from "@/lib/trips/types";

/** English keeps plain "en" (what the app has always shown); other languages use their Intl tag. */
const MONEY_LOCALE: Record<Locale, string> = { en: "en", ja: "ja-JP" };

function formatter(currency: string, locale: Locale): Intl.NumberFormat {
  return new Intl.NumberFormat(MONEY_LOCALE[locale], { style: "currency", currency, maximumFractionDigits: 0 });
}

/** Round an estimate so it doesn't look more precise than it is (¥12,340 -> ¥12,300). */
function roundEstimate(value: number): number {
  if (value < 100) return Math.round(value);
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / step) * step;
}

export function formatMoney(amount: number, currency: string, locale: Locale = DEFAULT_LOCALE): string {
  return formatter(currency, locale).format(roundEstimate(amount));
}

/** "¥8,000–12,000", or one amount when the range is tight. */
export function formatMoneyRange(money: Money, currency: string, locale: Locale = DEFAULT_LOCALE): string {
  const min = roundEstimate(money.min);
  const max = roundEstimate(money.max);
  if (max - min < Math.max(1, max * 0.02)) return formatter(currency, locale).format(max);
  if (locale !== "ja") return formatter(currency, locale).formatRange(min, max);
  // Japanese Intl gives "¥26,000 ～ ¥43,000"; like English, write the sign once and drop the
  // spaces ("¥26,000～43,000") so ranges stay on one line.
  const low = formatter(currency, locale).format(min);
  const high = formatter(currency, locale).format(max);
  const sign = low.match(/^[^\d-]+/)?.[0];
  return `${low}～${sign && high.startsWith(sign) ? high.slice(sign.length) : high}`;
}

/** An amount the traveler typed, shown as typed (no rounding beyond the currency's cents). */
export function formatMoneyExact(amount: number, currency: string, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(MONEY_LOCALE[locale], { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
}
