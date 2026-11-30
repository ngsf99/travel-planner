import "server-only";

import type { TransitStep, TransitVehicle, TravelMode } from "@/lib/trips/types";

// Routes API (Compute Routes). Walking, transit and driving without live traffic are all on the
// Essentials tier (10,000 free requests a month). Don't add routingPreference: TRAFFIC_AWARE or
// departure times for driving, which move requests to a pricier tier.
const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const FIELD_MASK = "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline";
// Public transport also asks for the steps, so the app can show lines and changes like Google Maps.
const TRANSIT_FIELD_MASK = [
  FIELD_MASK,
  "routes.legs.steps.travelMode",
  "routes.legs.steps.staticDuration",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.transitDetails.stopCount",
  "routes.legs.steps.transitDetails.headsign",
  "routes.legs.steps.transitDetails.stopDetails.departureStop.name",
  "routes.legs.steps.transitDetails.stopDetails.arrivalStop.name",
  "routes.legs.steps.transitDetails.stopDetails.departureTime",
  "routes.legs.steps.transitDetails.stopDetails.arrivalTime",
  "routes.legs.steps.transitDetails.transitLine.name",
  "routes.legs.steps.transitDetails.transitLine.nameShort",
  "routes.legs.steps.transitDetails.transitLine.color",
  "routes.legs.steps.transitDetails.transitLine.textColor",
  "routes.legs.steps.transitDetails.transitLine.vehicle.type",
].join(",");
const API_MODE: Record<TravelMode, string> = { walk: "WALK", transit: "TRANSIT", drive: "DRIVE" };

/** A message that's safe to show the traveler. */
export class RoutesError extends Error {}

/** Null when Google has no route for this mode (common for transit, and in Japan always). */
export type RouteResult = {
  durationSeconds: number;
  distanceMeters: number;
  polyline: string | null;
  /** Public transport only. */
  steps: TransitStep[] | null;
} | null;

type ApiStep = {
  travelMode?: string;
  staticDuration?: string;
  distanceMeters?: number;
  transitDetails?: {
    stopCount?: number;
    headsign?: string;
    stopDetails?: {
      departureStop?: { name?: string };
      arrivalStop?: { name?: string };
      departureTime?: string;
      arrivalTime?: string;
    };
    transitLine?: { name?: string; nameShort?: string; color?: string; textColor?: string; vehicle?: { type?: string } };
  };
};

type ApiResponse = {
  routes?: {
    duration?: string;
    distanceMeters?: number;
    polyline?: { encodedPolyline?: string };
    legs?: { steps?: ApiStep[] }[];
  }[];
};

export async function computeRoute(
  fromPlaceId: string,
  toPlaceId: string,
  mode: TravelMode,
  departureTime?: string,
): Promise<RouteResult> {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) throw new RoutesError("Travel times need GOOGLE_MAPS_SERVER_KEY in .env.local.");

  const response = await fetch(ROUTES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": mode === "transit" ? TRANSIT_FIELD_MASK : FIELD_MASK,
    },
    body: JSON.stringify({
      origin: { placeId: fromPlaceId },
      destination: { placeId: toPlaceId },
      travelMode: API_MODE[mode],
      languageCode: "en",
      // Transit depends on the timetable, so ask for a realistic time of day.
      ...(mode === "transit" && departureTime ? { departureTime } : {}),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (response.status === 403) {
    throw new RoutesError(
      "Google refused the travel-time request. Check that the Routes API is enabled and allowed on GOOGLE_MAPS_SERVER_KEY.",
    );
  }
  if (response.status === 400) {
    // Google can't route between these two places in this mode; remember that instead of retrying.
    console.warn(`[routes] ${mode} ${fromPlaceId} -> ${toPlaceId}: ${(await response.text()).slice(0, 200)}`);
    return null;
  }
  if (!response.ok) {
    throw new Error(`Routes API ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }

  const route = ((await response.json()) as ApiResponse).routes?.[0];
  const seconds = parseSeconds(route?.duration);
  if (!route || seconds === null) return null;
  return {
    durationSeconds: seconds,
    distanceMeters: route.distanceMeters ?? 0,
    polyline: route.polyline?.encodedPolyline ?? null,
    steps: mode === "transit" ? toTransitSteps(route.legs?.flatMap((leg) => leg.steps ?? []) ?? []) : null,
  };
}

/** "123s" -> 123. */
function parseSeconds(value: string | undefined): number | null {
  const seconds = value ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isFinite(seconds) ? seconds : null;
}

const VEHICLES: Record<string, TransitVehicle> = {
  BUS: "bus",
  INTERCITY_BUS: "bus",
  TROLLEYBUS: "bus",
  SHARE_TAXI: "bus",
  RAIL: "train",
  HEAVY_RAIL: "train",
  COMMUTER_TRAIN: "train",
  HIGH_SPEED_TRAIN: "train",
  LONG_DISTANCE_TRAIN: "train",
  MONORAIL: "train",
  SUBWAY: "subway",
  METRO_RAIL: "subway",
  TRAM: "tram",
  CABLE_CAR: "tram",
  FUNICULAR: "tram",
  FERRY: "ferry",
};

const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));
/** Only plain hex colours from Google ever reach a style attribute. */
const hexColor = (value: string | undefined) => (value && /^#[0-9a-f]{3,8}$/i.test(value) ? value : null);

/** Google lists every turn of a walk as its own step; merge them into one walk between rides. */
function toTransitSteps(apiSteps: ApiStep[]): TransitStep[] {
  const steps: TransitStep[] = [];
  let walkSeconds = 0;
  let walkMeters = 0;
  const flushWalk = () => {
    if (walkSeconds >= 30) steps.push({ kind: "walk", minutes: toMinutes(walkSeconds), meters: walkMeters });
    walkSeconds = 0;
    walkMeters = 0;
  };

  for (const step of apiSteps) {
    const details = step.transitDetails;
    if (step.travelMode !== "TRANSIT" || !details) {
      walkSeconds += parseSeconds(step.staticDuration) ?? 0;
      walkMeters += step.distanceMeters ?? 0;
      continue;
    }
    flushWalk();
    const line = details.transitLine ?? {};
    const stops = details.stopDetails ?? {};
    const scheduled =
      stops.departureTime && stops.arrivalTime
        ? (Date.parse(stops.arrivalTime) - Date.parse(stops.departureTime)) / 1000
        : Number.NaN;
    steps.push({
      kind: "ride",
      vehicle: VEHICLES[line.vehicle?.type ?? ""] ?? "other",
      line: (line.nameShort || line.name || "Transit").slice(0, 24),
      lineName: line.name ?? "",
      color: hexColor(line.color),
      textColor: hexColor(line.textColor),
      headsign: details.headsign ?? null,
      from: stops.departureStop?.name ?? "",
      to: stops.arrivalStop?.name ?? "",
      stops: details.stopCount ?? null,
      minutes: toMinutes(Number.isFinite(scheduled) ? scheduled : (parseSeconds(step.staticDuration) ?? 0)),
    });
  }
  flushWalk();
  return steps;
}
