import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiError } from "@google/genai";

import type { Dictionary } from "@/i18n/dictionaries";
import { AppError, errorText } from "@/lib/errors";

let client: Anthropic | null = null;

/** Lazily created so builds and pages that never call Claude don't need the key. */
export function anthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

/** An AI failure worth showing to the user, by error key. */
export class AiError extends AppError {}

/** What went wrong, in the page's language (`t`; English when left out). */
export function describeAiFailure(error: unknown, t?: Dictionary): string {
  if (error instanceof AppError) return errorText(error.code, t, error.vars);
  if (error instanceof GeminiError) {
    if (error.status === 429) return errorText("aiQuota", t);
    if (error.status === 403 || /api key/i.test(error.message)) return errorText("aiGeminiKey", t);
    return errorText("aiGeminiError", t, { status: error.status });
  }
  if (error instanceof Anthropic.AuthenticationError) return errorText("aiAnthropicKey", t);
  if (error instanceof Anthropic.RateLimitError) return errorText("aiRateLimited", t);
  if (error instanceof Anthropic.APIConnectionError) return errorText("aiConnection", t);
  if (error instanceof Anthropic.APIError) return errorText("aiClaudeError", t, { status: error.status ?? "?" });
  return errorText("generic", t);
}
