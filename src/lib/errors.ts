// Failures worth showing to the traveler. Server code throws or returns them by dictionary key
// (`t.errors`), so the page's language picks the words; the Error message is the English text,
// for the server log.

import { DICTIONARIES, type Dictionary } from "@/i18n/dictionaries";
import type { ErrorKey } from "@/i18n/dictionaries/en-errors";
import { fmt, type Vars } from "@/i18n/format";

export type { ErrorKey };

export class AppError extends Error {
  constructor(
    readonly code: ErrorKey,
    readonly vars: Vars = {},
  ) {
    super(fmt(DICTIONARIES.en.errors[code], vars));
  }
}

/** The error's words in the given language (English by default). */
export function errorText(code: ErrorKey, t: Dictionary = DICTIONARIES.en, vars: Vars = {}): string {
  return fmt(t.errors[code], vars);
}

/** A validation message that is an error key (zod `refine` messages), else the fallback key. */
export function issueText(message: string | undefined, fallback: ErrorKey, t: Dictionary): string {
  return errorText(message && message in t.errors ? (message as ErrorKey) : fallback, t);
}
