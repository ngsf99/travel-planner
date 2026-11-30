import "server-only";

import { buildCostMessage, COST_SYSTEM } from "./prompts";
import { CostParseOutput } from "./schemas";
import { streamStructured } from "./structured";

/** Reads a batch of stops' cost texts ("¥800-1,500 pp") into numbers. */
export function parseCosts(destination: string, texts: { id: string; text: string }[]): Promise<CostParseOutput> {
  return streamStructured({
    label: "costs",
    system: COST_SYSTEM,
    messages: [{ role: "user", content: buildCostMessage(destination, texts) }],
    schema: CostParseOutput,
    maxTokens: 8000,
    // Reading short notes, not planning: low effort keeps it quick and cheap.
    effort: "low",
  });
}
