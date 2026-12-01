// Shared types for server and client code. Keep this file free of server-only imports.

export const ACTIVITY_CATEGORIES = [
  "sight",
  "food",
  "activity",
  "shopping",
  "nightlife",
  "transport",
  "lodging",
  "rest",
  "other",
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const TRIP_STATUSES = ["draft", "generating", "ready", "failed"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

/** Free-text parts of the "new trip" form. Structured fields live on the trips row. */
export type TripBrief = {
  interests: string;
  mustDo: string;
  avoid: string;
  lodgingArea: string;
  notes: string;
};

/** Currencies the app can convert between (Frankfurter: European Central Bank daily rates). */
export const CURRENCIES = [
  ...["AUD", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP", "HKD"],
  ...["HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW", "MXN", "MYR", "NOK"],
  ...["NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR"],
];
export const isCurrency = (value: string) => CURRENCIES.includes(value);

export const PACES = ["relaxed", "balanced", "packed"] as const;
export type Pace = (typeof PACES)[number];

export type TravelerProfile = {
  pace: Pace;
  dayStart: string;
  dayEnd: string;
  dailyBudget: string;
  interests: string;
  food: string;
  transport: string;
  homeAirport: string;
  /** Budget totals are also shown in this currency. */
  homeCurrency: string;
  /** Country on the traveler's passport, for visa and entry fees. */
  passport: string;
  /** Their card's fee on spending in other currencies, in percent ("" when not set). */
  cardFeePercent: string;
  avoid: string;
  notes: string;
};

export const EMPTY_PROFILE: TravelerProfile = {
  pace: "balanced",
  dayStart: "09:00",
  dayEnd: "21:00",
  dailyBudget: "",
  interests: "",
  food: "",
  transport: "",
  homeAirport: "",
  homeCurrency: "USD",
  passport: "",
  cardFeePercent: "",
  avoid: "",
  notes: "",
};

export type SnapshotActivity = {
  id: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  category: ActivityCategory;
  description: string | null;
  tips: string | null;
  costEstimate: string | null;
  placeQuery: string | null;
  placeId: string | null;
  calendarEventId: string | null;
};

export type SnapshotDay = {
  dayNumber: number;
  date: string; // YYYY-MM-DD
  title: string;
  summary: string | null;
  activities: SnapshotActivity[];
};

/** The whole editable itinerary. Persisted as rows; also stored as JSON for undo. */
export type ItinerarySnapshot = {
  summary: string | null;
  days: SnapshotDay[];
};

export type PlaceInfo = {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  photoName: string | null;
  googleMapsUri: string | null;
  rating: number | null;
  openingHours: string[];
};

/** Typical temperatures for a trip's dates (multi-year averages, not a forecast) and what to wear. */
export type TripWeather = {
  /** The trip dates this was worked out for. It's redone if the trip's dates change. */
  startDate: string;
  endDate: string;
  /** The calendar window that was averaged: the trip dates, widened to at least a week. */
  windowStart: string;
  windowEnd: string;
  avgHighC: number;
  avgLowC: number;
  /** How many past years went into the average. */
  years: number;
  clothing: { summary: string; wear: string[]; tips: string[] };
};

export const TRAVEL_MODES = ["walk", "transit", "drive"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

export type TransitVehicle = "bus" | "train" | "subway" | "tram" | "ferry" | "other";

/** One part of a public-transport route, like Google Maps shows it: walk, ride, walk… */
export type TransitStep =
  | { kind: "walk"; minutes: number; meters: number }
  | {
      kind: "ride";
      vehicle: TransitVehicle;
      /** Short label for the line chip, e.g. "14", "U2", "Blue". */
      line: string;
      /** Full line name, e.g. "Russell Square - Putney Heath". */
      lineName: string;
      /** The line's own colours (#rrggbb), when the operator publishes them. */
      color: string | null;
      textColor: string | null;
      /** Direction shown on the vehicle. */
      headsign: string | null;
      from: string;
      to: string;
      stops: number | null;
      minutes: number;
    };

export type TravelOption = {
  mode: TravelMode;
  minutes: number;
  meters: number;
  /**
   * Public-transport routes only: the steps, how many times you change, and whether it's Claude's
   * estimate (Japan, where Google's Routes API has no transit data) rather than Google's route.
   */
  transit?: { transfers: number; steps: TransitStep[]; estimated: boolean };
};

/** Getting from one stop to the next. Keyed by the arriving activity's id. */
export type TravelLeg = {
  fromActivityId: string;
  /** What to show, in order: just the walk when it's short, otherwise transit and/or driving. */
  options: TravelOption[];
  /** Quickest of every mode that has a route, for spotting gaps that are too short. Null if none. */
  fastestMinutes: number | null;
  /** The route line to draw on the map (the first option's), as an encoded polyline. */
  polyline: string | null;
};

/** One charge read from a stop's cost text, e.g. "€3 pp" or "~€40-50 taxi". */
export type CostPart = { min: number; max: number; currency: string; per: "person" | "group" };
/** A stop's cost text as numbers. No parts and not free means the text gave no amount. */
export type ParsedCost = { free: boolean; parts: CostPart[] };

export type Money = { min: number; max: number };

/** Trip costs outside the stops. Claude estimates all but "custom", which the traveler adds. */
export const EXTRA_KINDS = [
  "getting_there",
  "stay",
  "tourist_tax",
  "transfers",
  "getting_around",
  "meals",
  "tips",
  "entry",
  "insurance",
  "data",
  "custom",
] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

export const COST_UNITS = ["trip", "day", "night"] as const;
export type CostUnit = (typeof COST_UNITS)[number];

/** An amount and what it covers: each traveler or the whole group, for the trip, each day or each night. */
export type CostBasis = { amount: Money; currency: string; per: "person" | "group"; unit: CostUnit };

/** Claude's estimate for one kind of trip cost, replaced whenever the trip or plan changes. */
export type ExtraEstimate = {
  id: Exclude<ExtraKind, "custom">;
  label: string;
  /** What the estimate assumed, or why it isn't counted. */
  note: string;
  /** null when it isn't counted: the origin is unknown, or the plan already prices it. */
  basis: CostBasis | null;
  /** Amounts that differ by day (meals, getting around), used instead of amount × days. */
  days?: { dayNumber: number; amount: Money }[];
  /** For per-person costs: the share of the adult amount each child pays (0.5 = half). */
  childShare?: number;
};

/** Claude's guess for one stop: a price when the plan has none, and what each child pays. */
export type StopEstimate = {
  currency: string;
  /** Only for stops without a usable price. */
  adult: { min: number; max: number; per: "person" | "group" } | null;
  /** Per child, in the order of the trip's child ages; only for per-person prices. */
  children: Money[] | null;
};

/** A cost the traveler added themselves ("Spa", "Souvenirs"). */
export type ExtraItem = { id: string; label: string; basis: CostBasis };

/** Stored on the trip (trips.extra_costs). */
export type TripExtras = {
  /** What the estimates were based on; they're redone when either changes. */
  tripKey?: string;
  planKey?: string;
  estimates?: ExtraEstimate[];
  /** The traveler's own number for an estimate, by its id; a null basis takes it out of the total. */
  overrides?: Record<string, { basis: CostBasis | null }>;
  items?: ExtraItem[];
  /** Added on top of everything for surprises, in percent. */
  bufferPercent?: number;
  /** Claude's stop guesses (see StopEstimate), with what they were based on. */
  stopEstimates?: { key: string; stops: Record<string, StopEstimate> };
};

/** One trip cost line as the budget card shows it. */
export type ExtraLine = {
  id: string;
  kind: ExtraKind;
  label: string;
  note: string | null;
  basis: CostBasis | null;
  source: "estimate" | "you";
  /** The traveler took it out of the total. */
  off: boolean;
  /** Claude's estimate, kept when the traveler overrides it so they can go back to it. */
  estimate: ExtraEstimate | null;
  /** Whole group, in the trip currency; null when not counted or it can't be converted. */
  total: Money | null;
};

/** Estimated spend for the whole trip, in the trip's main currency. */
export type BudgetSummary = {
  /** The currency most of the plan's prices are in; null until there are any. */
  currency: string | null;
  travelers: number;
  /** Everything (stops, trip costs, buffer) for the whole group, and the same divided by travelers. */
  total: Money;
  perPerson: Money;
  /** The stops in the plan, whole group. */
  stops: Money;
  extras: ExtraLine[];
  buffer: { percent: number; total: Money };
  /** Stops plus that day's meals and getting around, per person. */
  byDay: { dayNumber: number; perPerson: Money }[];
  /** The stops only, whole group. */
  byCategory: { category: ActivityCategory; total: Money }[];
  /** Stop counts: with a price, free, and with no usable price. */
  priced: number;
  free: number;
  unpriced: number;
  /** Stops whose cost text hasn't been read yet. */
  pending: number;
  /** True while the trip costs need (re-)estimating. */
  extrasPending: boolean;
  nights: number;
  /** 1 unit of the trip currency in the traveler's home currency (null if same or unavailable). */
  home: { currency: string; rate: number } | null;
  /** The traveler's budget for the trip, and the same in the trip currency when it can be converted. */
  target: { amount: number; currency: string; inTripCurrency: number | null } | null;
  /** Date of the exchange rates used, if any. */
  ratesDate: string | null;
  /** Ages of the children among the travelers. */
  childAges: number[];
  /** The card's fee on spending that isn't in the home currency. */
  cardFee: { percent: number; foreign: Money; total: Money } | null;
  /** Stops priced by Claude's guess because the plan had no usable price, and those guesses by stop id. */
  estimated: number;
  stopGuesses: Record<string, { min: number; max: number; per: "person" | "group"; currency: string }>;
  /** True while stop guesses (unpriced stops, children's prices) need (re-)estimating. */
  stopsPending: boolean;
};

export type TripMeta = {
  id: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: string | null;
  status: TripStatus;
  centerLat: number | null;
  centerLng: number | null;
  /** Null until worked out, or when it was worked out for different dates. */
  weather: TripWeather | null;
  updatedAt: string; // ISO
};

export type ChatMessageView = {
  id: string;
  role: "user" | "assistant";
  content: string;
  changeCount: number;
  canUndo: boolean;
  undone: boolean;
  createdAt: string; // ISO
};
