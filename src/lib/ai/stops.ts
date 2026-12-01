import "server-only";

import { buildStopsMessage, STOPS_SYSTEM, type StopsInput } from "./prompts";
import { StopEstimateOutput } from "./schemas";
import { streamStructured } from "./structured";

/** Prices for stops the plan doesn't price, and children's prices for per-person ones. */
export function estimateStops(input: StopsInput): Promise<StopEstimateOutput> {
  return streamStructured({
    label: "stops",
    system: STOPS_SYSTEM,
    messages: [{ role: "user", content: buildStopsMessage(input) }],
    schema: StopEstimateOutput,
    maxTokens: 8000,
    // Typical prices from general knowledge: low effort keeps it quick and cheap.
    effort: "low",
  });
}
