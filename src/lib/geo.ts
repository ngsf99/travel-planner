// Small geometry helpers shared by server and client code.

export type LatLng = { lat: number; lng: number };

/** Flat-earth distance in km: plenty accurate for comparing stops within one trip. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const x = (b.lng - a.lng) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return 111.2 * Math.hypot(x, b.lat - a.lat);
}
