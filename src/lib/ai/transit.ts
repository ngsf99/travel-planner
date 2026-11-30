import "server-only";

import { buildTransitMessage, TRANSIT_SYSTEM, type TransitLegInput } from "./prompts";
import { TransitEstimateOutput } from "./schemas";
import { streamStructured } from "./structured";

/** Claude's best guess at Google Maps-style transit routes for legs in Japan. */
export function estimateTransit(legs: TransitLegInput[]): Promise<TransitEstimateOutput> {
  return streamStructured({
    label: "transit-estimate",
    system: TRANSIT_SYSTEM,
    messages: [{ role: "user", content: buildTransitMessage(legs) }],
    schema: TransitEstimateOutput,
    maxTokens: 12_000,
    // Recall of well-known lines, not deep planning: low effort keeps it quick and cheap.
    effort: "low",
  });
}
