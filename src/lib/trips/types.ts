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

/** Estimated spend for the stops in the plan, in the trip's main currency. */
export type BudgetSummary = {
  /** The currency most of the plan's prices are in; null until costs are read. */
  currency: string | null;
  travelers: number;
  /** Whole group, and the same divided by travelers. */
  total: Money;
  perPerson: Money;
  byDay: { dayNumber: number; perPerson: Money }[];
  byCategory: { category: ActivityCategory; total: Money }[];
  /** Stop counts: with a price, free, and with no usable price. */
  priced: number;
  free: number;
  unpriced: number;
  /** Stops whose cost text hasn't been read yet. */
  pending: number;
  /** 1 unit of the trip currency in the traveler's home currency (null if same or unavailable). */
  home: { currency: string; rate: number } | null;
  /** The traveler's budget for the trip, and the same in the trip currency when it can be converted. */
  target: { amount: number; currency: string; inTripCurrency: number | null } | null;
  /** Date of the exchange rates used, if any. */
  ratesDate: string | null;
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
