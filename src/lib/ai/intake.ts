import "server-only";

import { buildIntakeMessage, INTAKE_SYSTEM } from "./prompts";
import { TripRequestOutput } from "./schemas";
import { streamStructured } from "./structured";

export type IntakeTurn = { role: "user" | "assistant"; content: string };

/** Reads the "plan my trip" chat into a structured request (or a follow-up question). */
export function readTripRequest(turns: IntakeTurn[], today: string): Promise<TripRequestOutput> {
  return streamStructured({
    label: "intake",
    system: INTAKE_SYSTEM,
    messages: [{ role: "user", content: buildIntakeMessage(turns, today) }],
    schema: TripRequestOutput,
    maxTokens: 4000,
    // A reading task, not a planning one: low effort keeps it quick and cheap.
    effort: "low",
  });
}
