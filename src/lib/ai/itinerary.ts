import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";

import { tripLength } from "@/lib/dates";
import { buildRefs, snapshotFromItinerary } from "@/lib/trips/apply-ops";
import type { ItinerarySnapshot, TravelerProfile } from "@/lib/trips/types";

import {
  buildEditMessage,
  buildGenerateMessage,
  EDIT_SYSTEM,
  GENERATE_SYSTEM,
  renderItinerary,
  type TripForPrompt,
} from "./prompts";
import { EditResponse, ItineraryOutput } from "./schemas";
import { streamStructured } from "./structured";

type Progress = (message: string) => void;

/** Generates a full itinerary. Reports "Writing day N" as the JSON streams in. */
export async function generateItinerary(
  trip: TripForPrompt,
  profile: TravelerProfile,
  onProgress: Progress,
  budget?: string | null,
): Promise<{ title: string; snapshot: ItinerarySnapshot }> {
  const dayCount = tripLength(trip.startDate, trip.endDate);
  let lastDay = 0;

  const output = await streamStructured({
    label: "generate",
    system: GENERATE_SYSTEM,
    messages: [{ role: "user", content: buildGenerateMessage(trip, profile, budget) }],
    schema: ItineraryOutput,
    // Long, multi-day JSON: streaming keeps this within HTTP limits.
    maxTokens: 64000,
    effort: "medium",
    onText: (text) => {
      const started = text.split('"day_number"').length - 1;
      if (started > lastDay) {
        lastDay = started;
        onProgress(`Writing day ${Math.min(started, dayCount)} of ${dayCount}…`);
      }
    },
  });

  return {
    title: output.trip_title.trim(),
    snapshot: snapshotFromItinerary(output, trip.startDate, dayCount, randomUUID),
  };
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/**
 * Asks Claude for edit operations. Earlier turns go in as plain text (stable, cacheable);
 * the current itinerary with fresh refs rides along with the new request.
 */
export async function proposeEdits(input: {
  trip: TripForPrompt;
  profile: TravelerProfile;
  snapshot: ItinerarySnapshot;
  history: ChatTurn[];
  request: string;
  /** The trip's budget, estimate and limits as text, if it has any. */
  budget?: string | null;
}): Promise<EditResponse & { idByRef: Map<string, string> }> {
  const { idByRef, refById } = buildRefs(input.snapshot);

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...normalizeHistory(input.history),
    {
      role: "user",
      content: buildEditMessage(
        input.trip,
        input.profile,
        renderItinerary(input.snapshot, refById),
        input.request,
        input.budget,
      ),
    },
  ];

  const response = await streamStructured({
    label: "edit",
    system: EDIT_SYSTEM,
    messages,
    schema: EditResponse,
    maxTokens: 32000,
    effort: "medium",
  });

  return { ...response, idByRef };
}

/** The API needs the conversation to start with a user turn and alternate roles. */
function normalizeHistory(history: ChatTurn[]): Anthropic.Beta.BetaMessageParam[] {
  const turns: Anthropic.Beta.BetaMessageParam[] = [];
  for (const turn of history) {
    if (turns.length === 0 && turn.role !== "user") continue;
    const last = turns.at(-1);
    if (last && last.role === turn.role) {
      last.content = `${last.content as string}\n\n${turn.content}`;
    } else {
      turns.push({ role: turn.role, content: turn.content });
    }
  }
  // The new request is a user turn, so history must end on an assistant turn.
  if (turns.at(-1)?.role === "user") turns.pop();
  return turns;
}
