// Money formatting shared by server and client. "en" keeps server and browser output identical.

import type { Money } from "@/lib/trips/types";

function formatter(currency: string): Intl.NumberFormat {
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 });
}

/** Round an estimate so it doesn't look more precise than it is (¥12,340 -> ¥12,300). */
function roundEstimate(value: number): number {
  if (value < 100) return Math.round(value);
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / step) * step;
}

export function formatMoney(amount: number, currency: string): string {
  return formatter(currency).format(roundEstimate(amount));
}

/** "¥8,000–12,000", or one amount when the range is tight. */
export function formatMoneyRange(money: Money, currency: string): string {
  const min = roundEstimate(money.min);
  const max = roundEstimate(money.max);
  if (max - min < Math.max(1, max * 0.02)) return formatter(currency).format(max);
  return formatter(currency).formatRange(min, max);
}

/** An amount the traveler typed, shown as typed (no rounding beyond the currency's cents). */
export function formatMoneyExact(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
}
