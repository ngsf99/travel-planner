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

/** The profile's fields, in the order the profile page asks for them, with what each one feeds. */
export const PROFILE_FIELDS: { name: keyof TravelerProfile; label: string; why: string }[] = [
  { name: "pace", label: "Pace", why: "how full a day is" },
  { name: "dayStart", label: "Day starts", why: "the first stop" },
  { name: "dayEnd", label: "Day ends", why: "the last stop" },
  { name: "transport", label: "Transport", why: "how you get between stops" },
  { name: "avoid", label: "Avoid", why: "what to leave out" },
  { name: "notes", label: "Anything else", why: "your own rules" },
  { name: "homeCurrency", label: "Home currency", why: "converted totals" },
  { name: "homeAirport", label: "Home airport", why: "flights in budgets" },
  { name: "passport", label: "Passport country", why: "visa and entry fees" },
  { name: "cardFeePercent", label: "Card fee abroad", why: "card fees in budgets" },
  { name: "dailyBudget", label: "Daily budget", why: "price level of stops" },
  { name: "interests", label: "Interests", why: "what goes in the plan" },
  { name: "food", label: "Food", why: "where you eat" },
];

/** How many of the profile's fields have something in them. */
export const profileFilled = (profile: TravelerProfile) =>
  PROFILE_FIELDS.filter((f) => String(profile[f.name]).trim()).length;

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
  /** Google's regular weekly hours as numbers. Null until fetched; empty when Google lists none. */
  openingPeriods: OpeningPeriod[] | null;
  /** IANA time zone (e.g. "Asia/Tokyo"), or null for places cached before it was kept. */
  timeZone: string | null;
};

/** A time in the place's own week: day 0 is Sunday, as Google gives it. */
export type WeekTime = { day: number; hour: number; minute: number };
/** One opening of a place's regular week. No close means open around the clock. */
export type OpeningPeriod = { open: WeekTime; close: WeekTime | null };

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

/** Someone on the trip: adults (p0, p1...) can pay and share costs; children (c0...) have ages. */
export type Person = { id: string; name: string; child: boolean };

export const EXPENSE_CATEGORIES = ["food", "transport", "tickets", "shopping", "stay", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Money spent on the trip (or a settlement between travelers). */
export type Expense = {
  id: string;
  kind: "expense" | "settlement";
  dayNumber: number | null;
  label: string;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  activityId: string | null;
  paidBy: string;
  /** Who it's for, as weights by person id (equal weights split evenly). */
  shares: Record<string, number>;
  method: PayMethod | null;
  note: string;
};

/** What's been spent against the estimate, and who owes whom. All amounts in the trip currency. */
export type SpendingSummary = {
  currency: string;
  people: Person[];
  expenses: Expense[];
  /** Logged spending plus what's paid on bookings (settlements excluded). */
  spent: number;
  byDay: { dayNumber: number; spent: number; estimate: Money }[];
  /** Spent before the trip (bookings paid ahead, expenses with no day). */
  beforeTrip: number;
  byCategory: { category: ExpenseCategory; spent: number; estimate: Money }[];
  balances: { personId: string; paid: number; share: number; balance: number }[];
  /** The fewest payments that settle everyone up. */
  transfers: { from: string; to: string; amount: number }[];
  /** Expenses in currencies that couldn't be converted, left out of the sums. */
  unconverted: number;
  limits: LimitCheck[];
  /** Days whose estimate or spending goes over the daily limit. */
  dayLimits: Record<number, "may" | "over">;
};

export const PAID_STATUSES = ["none", "part", "full"] as const;
export type PaidStatus = (typeof PAID_STATUSES)[number];
/** Where the rest of a booking is paid. */
export const PAY_AT = ["online", "at_checkin", "on_arrival", "at_place"] as const;
export type PayAt = (typeof PAY_AT)[number];
export const PAY_METHODS = ["card", "cash"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/** Something the traveler booked: a stop ("stop:<activity id>") or a trip cost ("cost:<line id>"). */
export type Booking = {
  itemKey: string;
  label: string;
  basis: CostBasis;
  paidStatus: PaidStatus;
  /** For a part payment: how much of the whole booking is paid, in its currency. */
  paidAmount: number;
  dueDate: string | null;
  payAt: PayAt | null;
  method: PayMethod | null;
  /** Person id of who paid; null means the trip owner. */
  paidBy: string | null;
  confirmation: string;
  notes: string;
};

/** A booking as the Payments view shows it, with its totals worked out. */
export type PaymentItem = Booking & {
  kind: "stop" | "cost";
  /** The day of the stop, or the day the rest is due during the trip. */
  dayNumber: number | null;
  /** Whole booking, paid and still to pay, in the booking's currency. */
  total: number;
  paid: number;
  remaining: number;
  status: "paid" | "due" | "overdue";
  /** A stop booking whose stop is no longer in the plan. */
  removed: boolean;
};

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
  /** For day-to-day costs (meals, getting around, tips): the share usually paid in cash there. */
  cashShare?: number;
};

/** Claude's guess for one stop: a price when the plan has none, and what each child pays. */
export type StopEstimate = {
  currency: string;
  /** Only for stops without a usable price. */
  adult: { min: number; max: number; per: "person" | "group" } | null;
  /** How it's usually paid there: "cash" when it's cash only (or nearly). */
  payment?: "card" | "cash" | "either";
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
  /** One local tip about paying in cash ("7-Eleven ATMs take foreign cards"). */
  cashTip?: string;
  /** The traveler's spending limits: a daily total, or per type (per day or for the trip). */
  limits?: Partial<Record<LimitKey, CostBasis>>;
};

export const LIMIT_KEYS = ["daily", "food", "transport", "tickets", "shopping", "stay", "other"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

/** A limit checked against the estimate and against what's been spent. */
export type LimitCheck = {
  key: LimitKey;
  basis: CostBasis;
  /** Whole group, trip currency: per day for the daily limit, else for the whole trip. */
  limit: number;
  /** Days over (daily limit), and by how much at most. */
  estimate: { level: "ok" | "may" | "over"; overBy: number; days: number[] };
  spent: { level: "ok" | "over"; amount: number; days: number[] };
};

/** One trip cost line as the budget card shows it. */
export type ExtraLine = {
  id: string;
  kind: ExtraKind;
  label: string;
  note: string | null;
  basis: CostBasis | null;
  source: "estimate" | "you" | "booked";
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
  /** Each priced stop's cost for the whole group, by activity id. */
  stopTotals: Record<string, Money>;
  /** True while stop guesses (unpriced stops, children's prices) need (re-)estimating. */
  stopsPending: boolean;
  payments: {
    /** Whole booked amount, paid so far and the rest of the trip still to pay, in the trip currency. */
    booked: number;
    paid: number;
    toPay: Money;
    items: PaymentItem[];
    /** Estimated trip costs not booked yet, whole group. */
    notBooked: { key: string; label: string; total: Money }[];
    /** Unbooked day-to-day spending (stops, meals, getting around) for the whole group, by day. */
    dayToDay: { dayNumber: number; total: Money }[];
  };
  cash: {
    total: Money;
    byDay: { dayNumber: number; total: Money }[];
    tip: string | null;
    /** Stops usually paid in cash, by activity id. */
    stops: string[];
  };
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
  /** Secret of the read-only share link, or null when the trip isn't shared. */
  shareToken: string | null;
  /** The trip's calendar in the owner's Google Calendar, once added there. */
  googleCalendar: { id: string; syncedAt: string | null } | null;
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

/** Sites the app links to for booking, by building a search link (never a guessed page address). */
export const BOOKING_SITES = ["tabelog", "hotpepper"] as const;
export type BookingSite = (typeof BOOKING_SITES)[number];

/** Something Claude says should be booked before the trip: a stop, or a trip cost like the stay. */
export type BookAheadItem = {
  /** "stop:<activity id>" or "cost:<line id>", the same keys bookings use. */
  key: string;
  need: "must" | "recommended";
  /** Book at least this many days before the day it's for. */
  leadDays: number;
  /** For bookings released on a fixed schedule: how many days before, and at what local time. */
  opensDaysBefore: number | null;
  opensAt: string;
  /** How to book, e.g. "Online on Tabelog or by phone". */
  how: string;
  /** Why it needs booking, e.g. "8-seat counter, fills weeks ahead". */
  reason: string;
  /** The name to search for on booking sites, in the local language (e.g. Japanese). */
  localName: string;
  sites: BookingSite[];
  /** English prefecture name for places in Japan (for Hot Pepper), else empty. */
  prefecture: string;
};

/** Stored on the trip (trips.book_ahead). */
export type TripBookAhead = {
  /** What the list was based on; it's redone when the stops or dates change. */
  key?: string;
  items?: BookAheadItem[];
  /** Items the traveler marked "walk-in is fine". */
  dismissed?: string[];
};

/** One row of the Book ahead card. */
export type BookAheadRow = BookAheadItem & {
  title: string;
  dayNumber: number | null;
  /** The date it's for (the stop's day, or the first day for trip costs). */
  date: string;
  bookBy: string;
  /** When bookings open, for fixed release schedules. */
  opensOn: string | null;
  status: "booked" | "late" | "soon" | "ok";
  dismissed: boolean;
  links: { label: string; url: string }[];
};
