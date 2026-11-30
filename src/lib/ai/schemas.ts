// Zod schemas for Claude's structured outputs. The SDK turns these into the JSON schema
// sent with the request and validates the response against them.
//
// Structured outputs don't support numeric or length constraints, so optional text is
// modelled as "empty string" (generation) or null (edits: "leave unchanged").
import { z } from "zod";

import { ACTIVITY_CATEGORIES } from "@/lib/trips/types";

export const ActivityOutput = z.object({
  start_time: z.string().describe('Local 24-hour start time, "HH:MM"'),
  end_time: z.string().describe('Local 24-hour end time, "HH:MM"'),
  title: z.string().describe("Short name of the stop, usually the venue name"),
  category: z.enum(ACTIVITY_CATEGORIES),
  description: z.string().describe("1-2 sentences on why this stop suits this traveler"),
  tips: z.string().describe("One practical tip, or an empty string"),
  cost_estimate: z
    .string()
    .describe('Per-person estimate in local currency, e.g. "¥1,500 pp" or "Free"; empty if unknown'),
  place_query: z
    .string()
    .describe(
      'Google Maps search text for the exact venue: name, neighborhood, city. Empty string when there is no single location (e.g. "Free time").',
    ),
});
export type ActivityOutput = z.infer<typeof ActivityOutput>;

export const ItineraryOutput = z.object({
  trip_title: z.string().describe('Short evocative trip title, e.g. "Kyoto in Bloom"'),
  summary: z.string().describe("2-3 sentence overview of the trip's shape"),
  days: z.array(
    z.object({
      day_number: z.number().int().describe("1 for the first date of the trip"),
      title: z.string().describe("Theme of the day in a few words"),
      summary: z.string().describe("One sentence on the day's flow"),
      activities: z.array(ActivityOutput),
    }),
  ),
});
export type ItineraryOutput = z.infer<typeof ItineraryOutput>;

/** What Claude reads out of the traveler's free-text "plan my trip" chat. */
export const TripRequestOutput = z.object({
  status: z
    .enum(["ready", "needs_info"])
    .describe('"ready" only when destination, start_date and end_date are all set'),
  reply: z
    .string()
    .describe("Short message to the traveler: a one-line confirmation if ready, otherwise one friendly question"),
  quick_replies: z
    .array(z.string())
    .describe("0-4 short tap-to-answer options for the question (e.g. destination names, '4 days'); empty if ready"),
  destination: z.string().describe("Chosen city/region/country; empty string if not chosen yet"),
  start_date: z.string().describe("YYYY-MM-DD, or empty string"),
  end_date: z.string().describe("YYYY-MM-DD, or empty string"),
  travelers: z.number().int().describe("Number of travelers; 0 if unknown"),
  budget: z.string().describe("Budget in their words, or empty string"),
  lodging_area: z.string().describe("Where they're staying, or empty string"),
  interests: z.string().describe("Interests and vibe they mentioned, or empty string"),
  must_do: z.string().describe("Specific things they want to do, or empty string"),
  avoid: z.string().describe("Things to avoid, or empty string"),
  notes: z.string().describe("Other useful details: occasion, arrival times, mobility, etc. Empty if none"),
});
export type TripRequestOutput = z.infer<typeof TripRequestOutput>;

/** What to wear, from the typical temperatures for the trip's dates and what's planned. */
export const ClothingOutput = z.object({
  summary: z
    .string()
    .describe("One short line on how the temperatures will feel, e.g. 'Warm afternoons, cool evenings: dress in layers'"),
  wear: z
    .array(z.string())
    .describe("4-7 specific clothing or footwear items with a few words on why, most important first"),
  tips: z
    .array(z.string())
    .describe("0-3 notes tied to specific plans or local dress customs, naming the day when relevant; empty if none"),
});
export type ClothingOutput = z.infer<typeof ClothingOutput>;

const nullableText = (what: string) => z.string().nullable().describe(`${what}; null to leave unchanged`);

export const EditOperation = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add_activity"),
    day: z.number().int().describe("Day number to add to"),
    position: z
      .number()
      .int()
      .describe("0-based index to insert at within that day; use the day's activity count to append"),
    activity: ActivityOutput,
  }),
  z.object({
    op: z.literal("update_activity"),
    ref: z.string().describe('Activity ref, e.g. "a7"'),
    start_time: nullableText('"HH:MM" start'),
    end_time: nullableText('"HH:MM" end'),
    title: nullableText("Title"),
    category: z.enum(ACTIVITY_CATEGORIES).nullable().describe("Category; null to leave unchanged"),
    description: nullableText("Description"),
    tips: nullableText("Tip"),
    cost_estimate: nullableText("Cost estimate"),
    place_query: nullableText("Google Maps search text (set it when the venue changes)"),
  }),
  z.object({
    op: z.literal("move_activity"),
    ref: z.string(),
    to_day: z.number().int(),
    position: z.number().int().describe("0-based index within the target day"),
  }),
  z.object({
    op: z.literal("remove_activity"),
    ref: z.string(),
  }),
  z.object({
    op: z.literal("update_day"),
    day: z.number().int(),
    title: nullableText("Day title"),
    summary: nullableText("Day summary"),
  }),
  z.object({
    op: z.literal("swap_days"),
    day_a: z.number().int(),
    day_b: z.number().int(),
  }),
]);
export type EditOperation = z.infer<typeof EditOperation>;

export const EditResponse = z.object({
  reply: z.string().describe("1-3 sentences to the traveler: what changed and anything to know"),
  operations: z.array(EditOperation),
});
export type EditResponse = z.infer<typeof EditResponse>;
