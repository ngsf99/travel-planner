import "server-only";

// Which model does each job. Change a line here to move a job between providers.

export type Provider = "claude" | "gemini";

/** Claude, only for planning a new trip. Haiku 5.5 is the cheapest current Claude model. */
export const CLAUDE_MODEL = "claude-haiku-5-5";

/**
 * Gemini on the free tier, tried in order. The Flash Lite alias answers in about a second; on
 * the free tier the full Flash models often take 5-50 s or report high demand. Each model has
 * its own free quota, so the backup also covers the first one's limit.
 */
export const GEMINI_MODELS = [process.env.GEMINI_MODEL || "gemini-flash-lite-latest", "gemini-3.6-flash"];

/** Every structured AI call, by its label. */
export const TASKS = {
  // Planning a whole trip needs real venues and sensible routing: the one paid call.
  generate: "claude",
  // Everything else runs on Gemini's free tier.
  edit: "gemini",
  intake: "gemini",
  extras: "gemini",
  stops: "gemini",
  costs: "gemini",
  "book-ahead": "gemini",
  clothing: "gemini",
  "transit-estimate": "gemini",
} as const satisfies Record<string, Provider>;

export type Task = keyof typeof TASKS;
