import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

import { AiError, anthropic } from "./client";
import { geminiStructured, type Turn } from "./gemini";
import { CLAUDE_MODEL, TASKS, type Task } from "./models";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

type StructuredRequest<T extends z.ZodType> = {
  /** Which job this is: picks the model (see models.ts) and shows up in the usage log line. */
  label: Task;
  system: string;
  /** Plain-text turns, starting with the user and alternating. */
  messages: Turn[];
  schema: T;
  maxTokens: number;
  /** Claude only. */
  effort: Effort;
  /** Called with the JSON text received so far, for progress UI. */
  onText?: (textSoFar: string) => void;
};

/**
 * One streamed AI call that returns schema-validated JSON, on the provider models.ts picks.
 * Claude calls fall back to Gemini's free tier if Claude can't be used (no key, no credit,
 * rate limited or down), so spending on Claude never goes past its prepaid credit.
 */
export async function streamStructured<T extends z.ZodType>(request: StructuredRequest<T>): Promise<z.infer<T>> {
  if (TASKS[request.label] === "gemini") return geminiStructured(request);
  if (!process.env.ANTHROPIC_API_KEY) return geminiStructured(request);
  try {
    return await claudeStructured(request);
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw error;
    console.warn(`[claude] ${request.label} failed (${error.status ?? "no status"}), using Gemini instead`);
    return geminiStructured(request);
  }
}

async function claudeStructured<T extends z.ZodType>(request: StructuredRequest<T>): Promise<z.infer<T>> {
  const stream = anthropic().beta.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: request.maxTokens,
    // Caches the stable prefix (system prompt + earlier turns) when it's long enough.
    cache_control: { type: "ephemeral" },
    system: request.system,
    messages: request.messages,
    output_config: {
      effort: request.effort,
      format: betaZodOutputFormat(request.schema),
    },
  });

  if (request.onText) {
    const onText = request.onText;
    stream.on("text", (_delta, snapshot) => onText(snapshot));
  }

  const message = await stream.finalMessage();
  logUsage(request.label, message);

  if (message.stop_reason === "refusal") {
    throw new AiError("Claude declined this request. Try rephrasing it.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new AiError("Claude's answer was cut off before it finished. Try a shorter trip or a smaller change.");
  }
  if (message.parsed_output == null) {
    throw new AiError("Claude's answer didn't match the expected format. Please try again.");
  }
  return message.parsed_output as z.infer<T>;
}

function logUsage(label: string, message: Anthropic.Beta.BetaMessage) {
  const u = message.usage;
  console.info(
    `[claude] ${label} model=${message.model} stop=${message.stop_reason} ` +
      `in=${u.input_tokens} out=${u.output_tokens} ` +
      `cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0}`,
  );
}
