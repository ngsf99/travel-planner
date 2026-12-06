import "server-only";

import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { AiError } from "./client";
import { GEMINI_MODELS } from "./models";

let client: GoogleGenAI | null = null;

/** Lazily created so builds and pages that never call Gemini don't need the key. */
function gemini(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new AiError("The Gemini API key is missing. Add GEMINI_API_KEY to .env.local.");
  }
  // v1beta: the Flash alias and responseJsonSchema are served there.
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, apiVersion: "v1beta" });
  return client;
}

export type Turn = { role: "user" | "assistant"; content: string };

type GeminiRequest<T extends z.ZodType> = {
  label: string;
  system: string;
  messages: Turn[];
  schema: T;
  maxTokens: number;
  onText?: (textSoFar: string) => void;
};

/** One streamed Gemini call that returns schema-validated JSON, moving to the next model when one is busy or out of quota. */
export async function geminiStructured<T extends z.ZodType>(request: GeminiRequest<T>): Promise<z.infer<T>> {
  for (const [i, model] of GEMINI_MODELS.entries()) {
    try {
      return await callModel(model, request);
    } catch (error) {
      const busy = error instanceof ApiError && [404, 429, 500, 503].includes(error.status);
      if (!busy || i === GEMINI_MODELS.length - 1) throw error;
      console.warn(`[gemini] ${request.label} ${model} unavailable (${error.status}), trying ${GEMINI_MODELS[i + 1]}`);
    }
  }
  throw new AiError("No Gemini model is set up.");
}

async function callModel<T extends z.ZodType>(model: string, request: GeminiRequest<T>): Promise<z.infer<T>> {
  const stream = await gemini().models.generateContentStream({
    model,
    contents: request.messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    config: {
      systemInstruction: request.system,
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(request.schema, { target: "draft-7" }),
      maxOutputTokens: request.maxTokens,
    },
  });

  let text = "";
  let finish: string | undefined;
  let usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } | undefined;
  let version: string | undefined;
  for await (const chunk of stream) {
    const delta = chunk.text;
    if (delta) {
      text += delta;
      request.onText?.(text);
    }
    finish = chunk.candidates?.[0]?.finishReason ?? finish;
    usage = chunk.usageMetadata ?? usage;
    version = chunk.modelVersion ?? version;
  }

  console.info(
    `[gemini] ${request.label} model=${version ?? model} stop=${finish} ` +
      `in=${usage?.promptTokenCount ?? 0} out=${usage?.candidatesTokenCount ?? 0} thinking=${usage?.thoughtsTokenCount ?? 0}`,
  );

  if (finish === "MAX_TOKENS") {
    throw new AiError("The answer was cut off before it finished. Try a shorter trip or a smaller change.");
  }
  if (finish && finish !== "STOP") {
    throw new AiError("Gemini declined this request. Try rephrasing it.");
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiError("The answer didn't match the expected format. Please try again.");
  }
  const parsed = request.schema.safeParse(json);
  if (!parsed.success) {
    console.warn(`[gemini] ${request.label} schema mismatch`, parsed.error.issues.slice(0, 5));
    throw new AiError("The answer didn't match the expected format. Please try again.");
  }
  return parsed.data;
}
