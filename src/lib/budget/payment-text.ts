// How a booking's payment reads ("Paid ✓", "¥23,000 due 9 Apr at check-in"). Plain functions,
// so Server Components (the print summary) and Client Components can both call them.

import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { formatDayMonth } from "@/lib/dates";
import { formatMoneyExact } from "@/lib/money";
import type { PaymentItem } from "@/lib/trips/types";

/** "9 Apr" from "2027-04-09". */
export function shortDate(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  return formatDayMonth(iso, locale);
}

/** "Paid ✓", "¥23,000 due 9 Apr at check-in", "Overdue: €40 due 2 Mar". */
export function paymentStatus(item: PaymentItem, t: Dictionary, locale: Locale): string {
  const b = t.trip.booking;
  if (item.status === "paid") return b.paid;
  const when = [item.dueDate && shortDate(item.dueDate, locale), item.payAt && b.payAt[item.payAt]].filter(Boolean).join(" ");
  const amount = formatMoneyExact(item.remaining, item.basis.currency, locale);
  const text = when ? fmt(b.dueWhen, { amount, when }) : fmt(b.due, { amount });
  return item.status === "overdue" ? fmt(b.overdue, { text }) : text;
}
