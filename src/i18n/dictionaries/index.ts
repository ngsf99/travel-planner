import type { Locale } from "../config";
import { en, type Dictionary } from "./en";
import { ja } from "./ja";

export type { Dictionary };

/** Every language's strings. Small enough to import eagerly; only one goes to the browser. */
export const DICTIONARIES: Record<Locale, Dictionary> = { en, ja };
