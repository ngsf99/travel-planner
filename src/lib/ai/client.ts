import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiError } from "@google/genai";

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
  if (error instanceof GeminiError) {
    if (error.status === 429) return "The free AI quota is used up for now. Try again in a minute, or tomorrow if it's the daily limit.";
    if (error.status === 403 || /api key/i.test(error.message)) return "The Gemini API key is missing or invalid. Check GEMINI_API_KEY in .env.local.";
    return `Gemini returned an error (${error.status}). Try again in a moment.`;
  }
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
