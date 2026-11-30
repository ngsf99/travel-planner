import "server-only";

import { buildExtrasMessage, EXTRAS_SYSTEM, type ExtrasInput } from "./prompts";
import { ExtrasEstimateOutput } from "./schemas";
import { streamStructured } from "./structured";

/** Typical costs the stops don't cover: getting there, the stay, transfers, getting around, meals. */
export function estimateExtras(input: ExtrasInput): Promise<ExtrasEstimateOutput> {
  return streamStructured({
    label: "extras",
    system: EXTRAS_SYSTEM,
    messages: [{ role: "user", content: buildExtrasMessage(input) }],
    schema: ExtrasEstimateOutput,
    maxTokens: 8000,
    // Typical prices from general knowledge, not planning: low effort keeps it quick and cheap.
    effort: "low",
  });
}
