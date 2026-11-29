import "server-only";

import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";

/**
 * Server-side refusal fallback: if the model declines a request, the API retries it on a
 * fallback model inside the same call ("default" picks the fallback by refusal category).
 */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;

/** Lazily created so builds and pages that never call Claude don't need the key. */
export function anthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

/** A failure worth showing to the user as-is. */
export class AiError extends Error {}

export function describeAiFailure(error: unknown): string {
  if (error instanceof AiError) return error.message;
  if (error instanceof Anthropic.AuthenticationError) {
    return "The Anthropic API key is missing or invalid. Check ANTHROPIC_API_KEY in .env.local.";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Claude is rate limited right now. Wait a minute and try again.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Couldn't reach the Anthropic API. Check your connection and try again.";
  }
  if (error instanceof Anthropic.APIError) {
    return `Claude returned an error (${error.status ?? "unknown"}). Try again in a moment.`;
  }
  return "Something went wrong. Check the server log and try again.";
}
