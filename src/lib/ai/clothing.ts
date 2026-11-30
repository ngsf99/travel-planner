import "server-only";

import { buildClothingMessage, CLOTHING_SYSTEM, type ClothingInput } from "./prompts";
import { ClothingOutput } from "./schemas";
import { streamStructured } from "./structured";

/** What to wear on the trip, from its typical temperatures and the planned stops. */
export function suggestClothing(input: ClothingInput): Promise<ClothingOutput> {
  return streamStructured({
    label: "clothing",
    system: CLOTHING_SYSTEM,
    messages: [{ role: "user", content: buildClothingMessage(input) }],
    schema: ClothingOutput,
    maxTokens: 2000,
    // Short advice from numbers and a plan: low effort keeps it quick and cheap.
    effort: "low",
  });
}
