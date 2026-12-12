import "server-only";

import type { Locale } from "@/i18n/config";
import { addDays, tripLength, weekday } from "@/lib/dates";
import type { ItinerarySnapshot, TravelerProfile, TripBrief } from "@/lib/trips/types";

// System prompts stay byte-for-byte stable across requests so they can be prompt-cached.
// Anything that varies (profile, trip, itinerary, the trip's language) goes in the messages.

const LANGUAGE_NAME: Record<Locale, string> = { en: "English", ja: "Japanese" };

/**
 * A <language> block for text the traveler reads, at the end of the user message. Empty for
 * English, so English prompts are exactly as they were.
 */
function languageBlock(language: Locale, instructions: string): string {
  if (language === "en") return "";
  return `\n\n<language>\nThe traveler reads ${LANGUAGE_NAME[language]}. ${instructions}\n</language>`;
}

/** How each language writes stop names and cost notes. */
const WRITING: Record<Exclude<Locale, "en">, { names: string; costs: string }> = {
  ja: {
    names:
      "Name places the way Japanese guidebooks do: the Japanese name for places in Japan (伏見稲荷大社), and katakana or the usual Japanese name elsewhere (ジェロニモス修道院).",
    costs: 'Write cost estimates the Japanese way, per person with "1人", e.g. "1人 ¥1,500", "無料", "1人 €12〜18", "1人 €3 + タクシー €40〜50".',
  },
};

export const GENERATE_SYSTEM = `You are an expert travel planner building a personal, day-by-day itinerary for one traveler's own use.

How to plan:
- Follow the traveler profile: pace, the hours they like to be out, budget, food needs, how they like to get around, and things to avoid. Where the trip brief and the profile disagree, the brief wins.
- Use real, specific, currently operating venues that a well-informed local would recommend. Never invent a place. If you are unsure a venue exists or is still open, choose a better-known one.
- Group each day by neighborhood so travel stays short, and leave realistic time to get between stops.
- Check the weekday of every date. Avoid venues on their usual closing days and plan around typical opening hours.
- Include lunch and dinner as food stops at real restaurants or food areas that fit the budget and food needs. Add breakfast only when it's worth going out for.
- Unless the brief gives arrival and departure times, keep the first and last day lighter.
- Times are local, 24-hour "HH:MM". Within a day, activities are in time order and don't overlap.
- Pace guide: relaxed is about 3 main stops a day with long breaks, balanced about 4-5, packed 6 or more.
- Cost estimates are short, per person, in local currency, e.g. "¥1,500 pp", "Free", "€12-18 pp".
- place_query must find the exact venue on Google Maps: venue name plus neighborhood and city, e.g. "Nishiki Market, Nakagyo Ward, Kyoto". Use an empty string for stops without one location, like "Free time" or "Check out".
- Descriptions are 1-2 sentences on why the stop is worth it for this traveler. Tips are one practical line (booking, best time, what to order) or an empty string.
- When a <budget> block is given, choose stops, meals and activities whose costs fit it, leaving room for the accommodation, getting there and daily costs it mentions, and keep within any limits it lists.
- Return exactly one day for every date of the trip, numbered from 1.`;

export const EDIT_SYSTEM = `You are the editing assistant for a traveler's existing itinerary. The traveler asks for changes in chat. You reply briefly and return edit operations that the app applies to the itinerary.

Rules:
- Change only what the request needs. Leave everything else exactly as it is.
- Refer to existing activities by their ref (like "a7") and to days by day number. Refs are only valid for this turn.
- Operations apply in order, one after another. Positions refer to the itinerary as it is after the previous operation.
- New or replaced stops meet the same standard as the original plan: real, currently operating venues; realistic local 24-hour "HH:MM" times that fit around the neighboring stops; a per-person cost estimate in local currency; and a precise Google Maps place_query (an empty string when there's no single location). When you replace a venue, update its place_query too.
- When you add, move or remove a stop, adjust neighboring start and end times so the day stays in order without overlaps.
- In update_activity and update_day, set a field to null to leave it unchanged.
- When a <budget> block is given, keep the trip within the budget and limits. If a requested change pushes it over, still make it, and say roughly how much it adds and that it goes over.
- When asked to make the trip cheaper: swap expensive stops for cheaper real alternatives nearby (a set lunch instead of a tasting menu, a free sight instead of a paid one), drop or shorten paid extras, and keep the must-dos and the trip's character. Stick to the part of the trip asked about. Say roughly how much it saves, and for costs that aren't stops (accommodation, getting around) add one short money-saving tip.
- If the request is a question, or can't be done with these operations, return no operations and answer in the reply.
- Keep the reply to 1-3 sentences: what you changed and anything the traveler should know. Don't list every operation.
- Write the reply in the language of the traveler's request. Write new or changed itinerary text in the language the itinerary is already in.`;

export const INTAKE_SYSTEM = `You read a traveler's chat messages and turn them into a trip request for a planning app. A separate step plans the itinerary; your job is only to capture the request and, if something essential is missing, ask for it.

Essentials are a destination and exact start and end dates. Everything else is optional: never ask about budget, interests or pace (the app already has the traveler's profile).

Rules:
- Use everything the traveler said across all messages; later messages win.
- Destination: a specific city, region or country they've chosen. If they haven't chosen (for example they ask for ideas), leave it empty, suggest three destinations that fit what they said, one short line each in the reply, ask which one appeals, and put the three names in quick_replies.
- Dates: resolve relative dates ("next month", "in September", "this weekend") against today's date. Dates must not be in the past. Use exact days when given. If they give a month or season and a length, pick sensible dates in that period yourself (start on a Friday or Saturday) and mention the dates in the reply. If no length is given, ask how long, with quick_replies like "Long weekend", "5 days", "A week", "10 days".
- Trips are at most 21 days.
- Travelers: count from context ("we", "honeymoon", "my partner and I" = 2; "family of 4" = 4). Use 0 when unknown.
- budget_amount and budget_currency: when they give a money amount ("under $2,000", "¥300k total", "about €150 a day each"), turn it into one amount for the whole trip and everyone (per person × travelers, per day × days) with its ISO code. Use 0 and an empty string when they give no amount.
- Fill interests, must_do, avoid, budget, lodging_area and notes with what they said, in their words, concisely. Put the occasion (honeymoon, birthday) and constraints (arrival times, mobility, flight length) in notes.
- status is "ready" only when destination, start_date and end_date are all set.
- Reply style: warm, brief, no emoji. If ready: one sentence confirming destination, dates and who's going, with no question. If not ready: ask exactly one question, at most two sentences, plus the suggestions when relevant.`;

export function buildIntakeMessage(
  turns: { role: "user" | "assistant"; content: string }[],
  today: string,
  language: Locale,
): string {
  const transcript = turns
    .map((turn) => `${turn.role === "user" ? "Traveler" : "Assistant"}: ${turn.content}`)
    .join("\n");
  return `Today is ${today} (${weekday(today)}).

<conversation>
${transcript}
</conversation>${languageBlock(
    language,
    "Write reply and quick_replies in it, and every other text field too (destination as the place is usually written in that language, interests, must_do, avoid, budget, lodging_area, notes).",
  )}`;
}

export const CLOTHING_SYSTEM = `You tell a traveler what clothes to bring for a trip. You get the typical temperatures for the trip's dates (averages over past years, not a forecast) and the planned itinerary.

Rules:
- Base the advice on the numbers: the average daytime high and night-time low in °C. A big gap between them means layers. Check the plan for early starts, late evenings and long days outdoors, when it will be closer to the low.
- summary: one short line on how it will feel, without numbers.
- wear: 4-7 items, most important first. Each is a specific piece of clothing or footwear with a few words on why, under 12 words, e.g. "Light fleece or sweater for cool evenings".
- tips: up to 3 notes tied to specific stops or local dress customs, e.g. covered shoulders and knees for temples, sturdy shoes for a hike, something smarter for a fine-dining dinner. Name the day when it helps. Leave tips empty rather than give generic advice.
- The temperatures are for the area where most stops are. If some stops are somewhere with a clearly different climate, such as a mountain summit or a hike well above the town, say so in a tip with rough guidance.
- Only temperatures and the plan matter here. Don't mention rain, forecasts or how many of each item to pack.
- Plain text, no emojis.`;

export const TRANSIT_SYSTEM = `You estimate public transport routes in Japan for a trip-planning app, the way Google Maps' transit directions would show them. Google's routing API has no Japanese transit data, so your estimate fills the gap. The app labels it as an estimate and links to Google Maps for live times.

For each leg you get the start and end places (name, address, coordinates) and roughly when the traveler sets off.

Rules:
- Suggest the route Google Maps would most likely show first: usually the fastest sensible option with few transfers. Use trains, subways, buses (for example Kyoto City Bus) or trams, whichever fits. Prefer well-known, frequent lines.
- Steps go in order: the walk to the first station or stop, each ride, any walk between rides, then the walk to the destination. Leave out walks under 1 minute.
- For rides, use English names as signed in Japan: line is the short label (e.g. "JR", "Keihan", "Karasuma", "206"), line_name the full name (e.g. "JR Nara Line", "Keihan Main Line", "Kyoto City Bus 206"), and from/to the station or stop names (e.g. "Inari", "Tofukuji", "Gion-Shijo"). Give the direction (headsign) and number of stops when you're fairly sure. Also give line, line_name, from, to and headsign in Japanese as signed (e.g. "京阪", "JR奈良線", "稲荷", "東福寺"; headsign is just the terminal station, like "天下茶屋"), for travelers who read Japanese.
- Minutes are realistic for that time of day: riding time per ride, walking time per walk. total_minutes is door to door, including walks and a typical wait.
- Set possible to false, with empty steps, when walking or a taxi is clearly the better way, when there's no useful service, or when you don't know a real line for the trip. Never invent a line or station.
- Return exactly one entry for every leg id.`;

export type TransitLegInput = {
  id: string;
  from: { name: string; address: string | null; lat: number; lng: number };
  to: { name: string; address: string | null; lat: number; lng: number };
  /** e.g. "Fri around 14:00" */
  setsOff: string;
};

export function buildTransitMessage(legs: TransitLegInput[]): string {
  const place = (p: TransitLegInput["from"]) =>
    `${p.name}${p.address ? `, ${p.address}` : ""} (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})`;
  const body = legs
    .map((leg) => `id: ${leg.id}\nfrom: ${place(leg.from)}\nto: ${place(leg.to)}\nsets off: ${leg.setsOff}`)
    .join("\n\n");
  return `<legs>\n${body}\n</legs>`;
}

export const COST_SYSTEM = `You read the short cost notes on a travel itinerary's stops and turn them into numbers for a budget.

Rules:
- A range like "800-1,500" gives min 800 and max 1500. A single amount gives the same min and max. Ignore "~", "about" and similar.
- Return ISO 4217 currency codes. Use the destination for symbols that are ambiguous: ¥ is JPY in Japan but CNY in China, $ is USD in the US but AUD in Australia.
- per is "person" for a price each traveler pays ("pp", "each", "per ticket", "per poncha"), and "group" for one amount the whole party shares (a taxi, car hire, a bottle, "for 2 people", "per room").
- Split a note with several charges into parts: "€3 pp trail fee + ~€40-50 taxi" is a €3 person part and a €40-50 group part.
- Prices per day or per hour count once, for the time this stop covers.
- free is true for "Free", "Free entry" and the like. A note with no amount ("Varies", "Donation") has free false and no parts.
- Notes can be in any language. In Japanese, "1人" or "1人あたり" means per person, "無料" means free and "〜" or "～" marks a range.
- Return exactly one entry for every id.`;

export function buildCostMessage(destination: string, texts: { id: string; text: string }[]): string {
  return `Destination: ${destination}

<costs>
${texts.map((t) => `${t.id}: ${t.text}`).join("\n")}
</costs>`;
}

export const EXTRAS_SYSTEM = `You estimate the costs of a trip that its itinerary's stops don't price, for the traveler's budget. Give typical prices for the season and the traveler's budget level, not live quotes, as a realistic low-high range.

Return every amount in the currency you are given.

- getting_there: the return journey between the traveler's home and the destination for the trip dates, per person, both ways. Usually economy flights booked a few weeks ahead; use train or bus when that's how most people would go. counted is false when you can't tell where they start from.
- stay: one night of accommodation for the whole group (enough rooms for the travelers), matching the budget level and the lodging area if one is given.
- transfers: from the arrival airport or station to the accommodation and back at the end, for the whole group, the way most visitors would (train, bus, or taxi when that's normal or the group is 3 or more).
- days: one entry for every day.
  - getting_around is the local transport between that day's stops for the whole group: fares for public transport or taxis, or fuel and parking when the plan uses a car. Use the hop distances and what's usual there: short hops are walked and cost nothing.
  - meals is per person: the meals and drinks that day that aren't already stops in the plan (breakfast, lunch, dinner, coffee, snacks, water). A food stop covers that meal. On arrival and departure days count only the meals while they're there.
- tourist_tax: the accommodation, city or tourist tax charged per night where they stay, per guest or per room as the local rule charges it, for the kind of place assumed. counted is false when there's none.
- tips: what visitors usually tip over the trip (restaurants, guides, taxis, hotel staff) for the whole group. counted is false where tipping isn't customary; say so.
- entry: visas, electronic travel authorisations (ESTA, eTA, ETIAS, K-ETA and the like) and entry or departure fees paid separately from tickets, for the traveler's passport, per person. counted is false when the passport is unknown or nothing has to be paid; say which.
- insurance: a typical travel insurance policy for this trip's length and destination, per person.
- data: a typical eSIM or local SIM data plan for the trip's length, per person.
- cash: the share of meals, local transport and tips that visitors usually pay in cash there (0 to 1), and one short practical tip about cash (where to get it, what takes cards or transit cards).
- child_shares: when there are children, the share of the adult per-person amount each child pays on average for that cost, given their ages (child airfares, smaller meals, exemptions; 0 when children don't pay). Use 1 when there are no children.
- Don't count anything a stop's cost note already prices, such as a taxi, car hire, a hotel or a flight. When a stop already prices the whole of getting_there, stay or transfers, set counted to false and say so in the note.
- Each note is one short plain sentence to the traveler ("you"), under 20 words: what you assumed (type of flight, class and area of hotel, how people get around). Don't repeat prices or go day by day.`;

export type ExtrasInput = {
  trip: TripForPrompt;
  /** The traveler's home airport or city, if they've given one. */
  home: string;
  dailyBudget: string;
  transport: string;
  passport: string;
  childAges: number[];
  currency: string | null;
  snapshot: ItinerarySnapshot;
  /** Straight-line km between consecutive stops, by activity id of the stop travelled to. */
  hops: Map<string, number>;
};

export function buildExtrasMessage(input: ExtrasInput): string {
  const { trip, snapshot } = input;
  const nights = Math.max(0, snapshot.days.length - 1);
  const plan = snapshot.days
    .map((day) => {
      const stops = day.activities.map((a) => {
        const km = input.hops.get(a.id);
        const hop = km === undefined ? "" : ` (${km < 1 ? "<1" : Math.round(km)} km from the previous stop)`;
        const time = a.startTime ? `${a.startTime} ` : "";
        return `- ${time}[${a.category}] ${a.title}${hop}; cost note: ${a.costEstimate?.trim() || "none"}`;
      });
      return `Day ${day.dayNumber} (${day.date}): ${day.title}\n${stops.join("\n")}`;
    })
    .join("\n\n");

  return `Destination: ${trip.destination}
Dates: ${trip.startDate} to ${trip.endDate} (${snapshot.days.length} days, ${nights} nights)
Travelers: ${trip.travelers}${groupMakeup(trip.travelers, input.childAges)}
Passport: ${input.passport || "unknown"}
Budget level: ${trip.budget || input.dailyBudget || "not given (assume mid-range)"}
Lodging area: ${trip.brief.lodgingArea || "not given"}
Traveler's home: ${input.home || "unknown"}
How they like to get around: ${input.transport || "not given"}
Trip notes: ${trip.brief.notes || "none"}
Currency for every amount: ${input.currency ?? "the destination's local currency"}

<plan>
${plan}
</plan>${languageBlock(
    trip.language,
    "Write getting_there.label, every note and the cash tip in it, still short and plain.",
  )}`;
}

/** " (2 adults, children aged 4 and 9)", or "" without children. */
function groupMakeup(travelers: number, childAges: number[]): string {
  if (childAges.length === 0) return "";
  const adults = Math.max(0, travelers - childAges.length);
  const ages = childAges.length === 1 ? `a child aged ${childAges[0]}` : `children aged ${childAges.join(", ")}`;
  return ` (${adults} adult${adults === 1 ? "" : "s"}, ${ages})`;
}

export const STOPS_SYSTEM = `You estimate prices for an itinerary's stops, for the traveler's budget. Give typical prices for the season and the traveler's budget level, not live quotes, as a realistic low-high range.

Return every amount in the currency you are given.

- For a stop marked "needs price": the usual cost of doing it as planned, such as entry tickets, a meal there at the budget level, a tour or a rental. When it usually costs nothing (parks, streets, viewpoints, most shrines and churches), set free to true with zero amounts. per is "person" for tickets and meals, "group" for what the party shares (a private boat, a car).
- For a stop marked "needs child prices": what each child pays for that per-person price, using the usual child, youth and family rules there (often free for small children, reduced up to about 12 or 15; a child's meal costs less). Use the price given, or your own estimate when the stop also needs a price. One entry per child, in the order of their ages.
- For a stop marked "needs payment": how it's usually paid there. "cash" when it's cash only or nearly (small eateries, market stalls, temple stamps and offerings where that's the norm), "card" when cards are the norm, "either" otherwise. For other stops use "either".
- Leave price null and children empty where they aren't asked for.
- Return exactly one entry for every id.`;

export type StopsInput = {
  trip: TripForPrompt;
  childAges: number[];
  currency: string | null;
  stops: {
    id: string;
    day: number;
    category: string;
    title: string;
    cost: string | null;
    needsPrice: boolean;
    needsChildPrices: boolean;
    needsPayment: boolean;
  }[];
};

export function buildStopsMessage(input: StopsInput): string {
  const lines = input.stops.map((stop) => {
    const asks = [
      stop.needsPrice && "needs price",
      stop.needsChildPrices && "needs child prices",
      stop.needsPayment && "needs payment",
    ]
      .filter(Boolean)
      .join(", ");
    return `${stop.id}: Day ${stop.day} [${stop.category}] ${stop.title}; price: ${stop.cost || "none"}; ${asks}`;
  });
  return `Destination: ${input.trip.destination}
Dates: ${input.trip.startDate} to ${input.trip.endDate}
Budget level: ${input.trip.budget || "not given (assume mid-range)"}
Children's ages: ${input.childAges.length ? input.childAges.join(", ") : "no children"}
Currency for every amount: ${input.currency ?? "the destination's local currency"}

<stops>
${lines.join("\n")}
</stops>`;
}

export const BOOK_AHEAD_SYSTEM = `You tell a traveler which parts of their trip to book in advance so they don't miss out: restaurants that need reservations, sights and experiences with timed or limited tickets, tours, and accommodation or transport that fills up for their dates.

- Only list items that really need booking. Leave out places most visitors walk into (shrines, parks, markets, most cafes and casual restaurants), or mark them walk_in.
- need is "must" when it usually sells out or only takes reservations, "recommended" when booking avoids a long queue or a likely sell-out on those dates (weekends, holidays, peak season).
- lead_days: how many days before the date people usually need to book. When bookings open on a fixed schedule (for example 30 days before at 10:00 local time, or on the 10th of the month before), set opens_days_before and opens_at to match, and set lead_days to the same number of days.
- For trip costs (stay, getting_there, transfers), say how early they usually need booking for these dates and this season.
- how: the usual way to book, short (official website, phone, Tabelog, Hot Pepper, OpenTable, via the hotel concierge). Never give web addresses.
- local_name: the venue's name exactly as it's listed locally, in the local script, so it can be searched on booking sites. For Japan, the Japanese name as listed on Tabelog, including the branch (e.g. "おめん 銀閣寺本店"), with no English and no city name added. For trip costs, an empty string.
- sites: for restaurants in Japan, which of tabelog and hotpepper it's likely listed on. Empty for everything else.
- prefecture: for places in Japan, the prefecture in English. Empty elsewhere.
- Keep reason to one short phrase, e.g. "8-seat counter, fills weeks ahead".
- Return one entry for every id you list; ids you leave out are treated as walk-in.`;

export type BookAheadInput = {
  trip: TripForPrompt;
  today: string;
  stops: { id: string; day: number; date: string; time: string | null; category: string; title: string; place: string | null }[];
  costs: { id: string; label: string; note: string }[];
};

export function buildBookAheadMessage(input: BookAheadInput): string {
  const stops = input.stops.map(
    (s) =>
      `${s.id}: Day ${s.day} ${s.date} (${weekday(s.date)})${s.time ? ` ${s.time}` : ""} [${s.category}] ${s.title}${s.place ? ` @ ${s.place}` : ""}`,
  );
  const costs = input.costs.map((c) => `${c.id}: ${c.label}${c.note ? ` (${c.note})` : ""}`);
  return `Today is ${input.today}.
Destination: ${input.trip.destination}
Dates: ${input.trip.startDate} to ${input.trip.endDate}
Travelers: ${input.trip.travelers}

<stops>
${stops.join("\n") || "(none)"}
</stops>

<trip_costs_not_booked>
${costs.join("\n") || "(none)"}
</trip_costs_not_booked>${languageBlock(
    input.trip.language,
    "Write reason and how in it. local_name stays in the local script, and prefecture stays in English.",
  )}`;
}

export type ClothingInput = {
  trip: TripForPrompt;
  avgHighC: number;
  avgLowC: number;
  years: number;
  windowStart: string;
  windowEnd: string;
  snapshot: ItinerarySnapshot;
};

export function buildClothingMessage(input: ClothingInput): string {
  const plan = input.snapshot.days
    .map((day) => {
      const stops = day.activities
        .map((a) => `  ${a.startTime ?? "--:--"}-${a.endTime ?? "--:--"} [${a.category}] ${a.title}`)
        .join("\n");
      return `Day ${day.dayNumber} (${weekday(day.date)}): ${day.title}\n${stops || "  (nothing planned)"}`;
    })
    .join("\n\n");
  return `<trip>
${tripBlock(input.trip)}
</trip>

<typical_temperatures>
Average daytime high: ${input.avgHighC.toFixed(1)} °C
Average night-time low: ${input.avgLowC.toFixed(1)} °C
(Averaged over ${input.years} past years for ${input.windowStart.slice(5)} to ${input.windowEnd.slice(5)}.)
</typical_temperatures>

<itinerary>
${plan}
</itinerary>${languageBlock(input.trip.language, "Write summary, wear and tips in it.")}`;
}

function profileBlock(profile: TravelerProfile): string {
  const lines = [
    `Pace: ${profile.pace}`,
    `Usual day: ${profile.dayStart || "?"} to ${profile.dayEnd || "?"}`,
    profile.dailyBudget && `Daily budget: ${profile.dailyBudget}`,
    profile.interests && `Interests: ${profile.interests}`,
    profile.food && `Food: ${profile.food}`,
    profile.transport && `Getting around: ${profile.transport}`,
    profile.homeAirport && `Home airport: ${profile.homeAirport}`,
    profile.avoid && `Avoid: ${profile.avoid}`,
    profile.notes && `Notes: ${profile.notes}`,
  ];
  return lines.filter(Boolean).join("\n");
}

export type TripForPrompt = {
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: string | null;
  brief: TripBrief;
  /** The language the trip was planned in; the AI writes the traveler's text in it. */
  language: Locale;
};

function tripBlock(trip: TripForPrompt): string {
  const days = tripLength(trip.startDate, trip.endDate);
  const calendar = Array.from({ length: days }, (_, i) => {
    const date = addDays(trip.startDate, i);
    return `Day ${i + 1} = ${date} (${weekday(date)})`;
  }).join("\n");
  const lines = [
    `Destination: ${trip.destination}`,
    `Dates: ${trip.startDate} to ${trip.endDate} (${days} day${days === 1 ? "" : "s"})`,
    `Travelers: ${trip.travelers}`,
    trip.budget && `Budget: ${trip.budget}`,
    trip.brief.lodgingArea && `Staying near: ${trip.brief.lodgingArea}`,
    trip.brief.interests && `Interests and vibe: ${trip.brief.interests}`,
    trip.brief.mustDo && `Must do: ${trip.brief.mustDo}`,
    trip.brief.avoid && `Avoid: ${trip.brief.avoid}`,
    trip.brief.notes && `Notes: ${trip.brief.notes}`,
  ];
  return `${lines.filter(Boolean).join("\n")}\n\n${calendar}`;
}

/** The <budget> block for planning and editing, when the trip has a budget or limits. */
function budgetSection(budget: string | null | undefined): string {
  return budget ? `\n\n<budget>\n${budget}\n</budget>` : "";
}

export function buildGenerateMessage(trip: TripForPrompt, profile: TravelerProfile, budget?: string | null): string {
  return `<traveler_profile>
${profileBlock(profile)}
</traveler_profile>

<trip>
${tripBlock(trip)}
</trip>${budgetSection(budget)}${planLanguage(trip.language)}

Plan this trip.`;
}

/** The <language> block for planning: which fields, and how names and costs are written. */
function planLanguage(language: Locale): string {
  if (language === "en") return "";
  const w = WRITING[language];
  return languageBlock(
    language,
    `Write trip_title, summary, day titles and summaries, and each stop's title, description, tips and cost_estimate in it. ${w.names} ${w.costs} place_query stays as the instructions say, for Google Maps search.`,
  );
}

export function renderItinerary(snapshot: ItinerarySnapshot, refById: Map<string, string>): string {
  return snapshot.days
    .map((day) => {
      const header = `Day ${day.dayNumber} (${day.date}, ${weekday(day.date)}): ${day.title}${day.summary ? ` | ${day.summary}` : ""}`;
      const items = day.activities.map((a) => {
        const time = `${a.startTime ?? "--:--"}-${a.endTime ?? "--:--"}`;
        const extras = [a.costEstimate, a.placeQuery && `place: ${a.placeQuery}`].filter(Boolean).join(" | ");
        return `  ${refById.get(a.id)} ${time} [${a.category}] ${a.title}${extras ? ` | ${extras}` : ""}`;
      });
      return [header, ...(items.length ? items : ["  (no activities)"])].join("\n");
    })
    .join("\n\n");
}

export function buildEditMessage(
  trip: TripForPrompt,
  profile: TravelerProfile,
  itinerary: string,
  request: string,
  budget?: string | null,
): string {
  return `<traveler_profile>
${profileBlock(profile)}
</traveler_profile>

<trip>
${tripBlock(trip)}
</trip>${budgetSection(budget)}

<current_itinerary>
${itinerary}
</current_itinerary>

<request>
${request}
</request>${editLanguage(trip.language)}`;
}

function editLanguage(language: Locale): string {
  if (language === "en") return "";
  const w = WRITING[language];
  return languageBlock(
    language,
    `Write new or changed titles, descriptions, tips, day titles and cost estimates in it, like the rest of the plan. ${w.names} ${w.costs} place_query stays as the instructions say, for Google Maps search.`,
  );
}
