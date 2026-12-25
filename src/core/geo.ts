import type { LatLng } from '../types';

const EARTH_RADIUS_M = 6_371_000;
const rad = (degrees: number) => degrees * Math.PI / 180;

/** Straight-line distance over the ground (haversine). */
export function metres(a: LatLng, b: LatLng): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
