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
  budget_amount: z.number().describe("Money amount for the whole trip and everyone, when they gave one; 0 otherwise"),
  budget_currency: z.string().describe("ISO 4217 code of budget_amount, e.g. USD; empty string when there's no amount"),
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

/** Claude's estimate of public transport routes in Japan, where Google's Routes API has no transit data. */
export const TransitEstimateOutput = z.object({
  legs: z.array(
    z.object({
      id: z.string().describe('The leg id from the input, e.g. "l3"'),
      possible: z
        .boolean()
        .describe("false when public transport makes no sense here or you don't know a real line for it"),
      total_minutes: z.number().int().describe("Door to door, including walks and a typical wait; 0 if not possible"),
      steps: z
        .array(
          z.object({
            kind: z.enum(["walk", "ride"]),
            minutes: z.number().int(),
            vehicle: z.enum(["bus", "train", "subway", "tram", "ferry", "other"]).describe('Ride type; "other" for walks'),
            line: z.string().describe('Short label as on signs, e.g. "JR", "Keihan", "Karasuma", "206"; empty for walks'),
            line_name: z.string().describe('Full English line name, e.g. "JR Nara Line"; empty for walks'),
            from: z.string().describe("Station or stop where the ride starts; empty for walks"),
            to: z.string().describe("Station or stop where the ride ends; empty for walks"),
            headsign: z.string().describe("Direction or terminal if known, else empty"),
            stops: z.number().int().describe("Number of stops if fairly sure, else 0"),
            line_ja: z.string().describe('line in Japanese as signed, e.g. "JR", "京阪", "堺筋線", "206"; empty for walks'),
            line_name_ja: z.string().describe('line_name in Japanese as signed, e.g. "JR奈良線"; empty for walks'),
            from_ja: z.string().describe('from in Japanese as signed, e.g. "稲荷"; empty for walks'),
            to_ja: z.string().describe('to in Japanese as signed, e.g. "東福寺"; empty for walks'),
            headsign_ja: z.string().describe('The terminal station only, in Japanese, e.g. "天下茶屋" (no 行き or 方面); empty if unknown'),
          }),
        )
        .describe("Walks and rides in order; empty if not possible"),
    }),
  ),
});
export type TransitEstimateOutput = z.infer<typeof TransitEstimateOutput>;

/** Stops' cost texts read into numbers for the budget. */
export const CostParseOutput = z.object({
  costs: z.array(
    z.object({
      id: z.string().describe('The id from the input, e.g. "c4"'),
      free: z.boolean().describe("true when it costs nothing"),
      parts: z
        .array(
          z.object({
            min: z.number(),
            max: z.number(),
            currency: z.string().describe("ISO 4217 code, e.g. JPY, EUR"),
            per: z
              .enum(["person", "group"])
              .describe('"person" for a price each traveler pays; "group" for one amount the whole party shares'),
          }),
        )
        .describe("One entry per separate charge; empty if free or no amount is given"),
    }),
  ),
});
export type CostParseOutput = z.infer<typeof CostParseOutput>;

const range = (what: string) => ({
  min: z.number().describe(`Low end: ${what}`),
  max: z.number().describe(`High end: ${what}`),
});

/** Typical costs of a trip that its stops don't price, for the budget. */
export const ExtrasEstimateOutput = z.object({
  currency: z.string().describe("ISO 4217 code that every amount below is in"),
  getting_there: z.object({
    counted: z.boolean().describe("false when the traveler's home is unknown or a stop already prices it"),
    label: z.string().describe('Short, e.g. "Return flights from Tokyo (HND)" or "Return Shinkansen from Tokyo"'),
    note: z.string().describe("What you assumed, or why it isn't counted"),
    ...range("per person, both ways"),
  }),
  stay: z.object({
    counted: z.boolean().describe("false when a stop already prices the accommodation or there are no nights"),
    note: z.string().describe("Type of place, area and rooms assumed, or why it isn't counted"),
    ...range("one night for the whole group"),
  }),
  transfers: z.object({
    counted: z.boolean().describe("false when no transfer is needed or a stop already prices it"),
    note: z.string().describe("How you assumed they get there, or why it isn't counted"),
    ...range("arrival and departure together, whole group"),
  }),
  days: z.array(
    z.object({
      day: z.number().int().describe("Day number"),
      getting_around: z.object(range("local transport between the stops that day, whole group")),
      meals: z.object(range("meals and drinks not already stops in the plan, per person")),
    }),
  ),
  getting_around_note: z.string().describe("How you assumed they get around"),
  meals_note: z.string().describe("Which meals you counted and at what level"),
  tourist_tax: z.object({
    counted: z.boolean().describe("false when the destination charges none"),
    note: z.string().describe("Which tax and how it's charged, or that there is none"),
    per: z.enum(["person", "group"]).describe('"person" when charged per guest, "group" when per room'),
    ...range("one night, per guest or per room as `per` says"),
  }),
  tips: z.object({
    counted: z.boolean().describe("false where tipping isn't customary"),
    note: z.string().describe("What's usually tipped, or that it isn't customary"),
    ...range("the whole trip, whole group"),
  }),
  entry: z.object({
    counted: z.boolean().describe("false when the passport is unknown or nothing has to be paid"),
    note: z.string().describe("Which visa, travel authorisation or fee, or why it isn't counted"),
    ...range("per person, paid separately from tickets"),
  }),
  insurance: z.object({
    counted: z.boolean(),
    note: z.string().describe("The kind of policy assumed"),
    ...range("per person, whole trip"),
  }),
  data: z.object({
    counted: z.boolean(),
    note: z.string().describe("The kind of eSIM or SIM plan assumed"),
    ...range("per person, whole trip"),
  }),
  child_shares: z
    .object({
      getting_there: z.number(),
      meals: z.number(),
      tourist_tax: z.number(),
      entry: z.number(),
      insurance: z.number(),
      data: z.number(),
    })
    .describe("Share of the adult per-person amount a child pays on average, 0 to 1 (0 = free); 1 when there are no children"),
  cash: z.object({
    meals: z.number().describe("Share of meals usually paid in cash there, 0 to 1"),
    getting_around: z.number().describe("Share of local transport fares usually paid in cash, 0 to 1"),
    tips: z.number().describe("Share of tips given in cash, 0 to 1"),
    tip: z.string().describe("One short, practical tip about cash there (where to get it, what takes cards)"),
  }),
});
export type ExtrasEstimateOutput = z.infer<typeof ExtrasEstimateOutput>;

/** Prices for stops the plan doesn't price, and what children pay for per-person prices. */
export const StopEstimateOutput = z.object({
  currency: z.string().describe("ISO 4217 code that every amount below is in"),
  stops: z.array(
    z.object({
      id: z.string().describe('The id from the input, e.g. "s4"'),
      price: z
        .object({
          free: z.boolean(),
          per: z.enum(["person", "group"]),
          ...range("the stop's usual cost"),
        })
        .nullable()
        .describe('Only for stops marked "needs price"; null otherwise'),
      children: z
        .array(z.object(range("what this child pays")))
        .describe('Only for stops marked "needs child prices": one entry per child, in age order; empty otherwise'),
      payment: z
        .enum(["card", "cash", "either"])
        .describe('"cash" when it\'s cash only or nearly; "card" when cards are the norm; "either" otherwise'),
    }),
  ),
});
export type StopEstimateOutput = z.infer<typeof StopEstimateOutput>;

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

/** What should be booked ahead of the trip, and how. */
export const BookAheadOutput = z.object({
  items: z.array(
    z.object({
      id: z.string().describe('The id from the input, e.g. "s4" or "stay"'),
      need: z
        .enum(["must", "recommended", "walk_in"])
        .describe('"must" when it sells out or needs a reservation; "recommended" when booking avoids a long wait or disappointment'),
      lead_days: z.number().int().describe("Book at least this many days before the date it's for"),
      opens_days_before: z
        .number()
        .int()
        .describe("When bookings open on a fixed schedule (e.g. 30 days before at 10:00), how many days before; 0 otherwise"),
      opens_at: z.string().describe('Local time bookings open, e.g. "10:00 JST"; empty string if not fixed'),
      how: z.string().describe("How to book, short: official site, phone, Tabelog, Hot Pepper, via the hotel..."),
      reason: z.string().describe("Why booking matters, one short phrase"),
      local_name: z
        .string()
        .describe("The venue's name as listed locally, in the local script (Japanese for Japan), for searching booking sites"),
      sites: z
        .array(z.enum(["tabelog", "hotpepper"]))
        .describe("For restaurants in Japan: the booking sites it's likely listed on; empty otherwise"),
      prefecture: z.string().describe('For places in Japan, the prefecture in English, e.g. "Kyoto"; empty otherwise'),
    }),
  ),
});
export type BookAheadOutput = z.infer<typeof BookAheadOutput>;
