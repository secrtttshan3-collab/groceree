import type { AppState, Photo } from '../types';
import { resolve } from './names';

/** The id a place has now: it can get another one when it is sent, and again when it is merged. */
export const placeKey = (s: AppState, placeId: string): string =>
  resolve(s.movedIds?.[placeId] ?? placeId, s.catalog?.places ?? []);

export const pictureUrl = (jpeg: string): string => `data:image/jpeg;base64,${jpeg}`;

/** The shopper's own photo of a place, else the store's. */
export function photoFor(s: AppState, photos: Photo[], placeId: string): Photo | null {
  const key = placeKey(s, placeId);
  const here = photos.filter(p => placeKey(s, p.placeId) === key);
  const own = here.filter(p => p.mine);
  // Two stalls that were merged can both have one.
  return own.length ? own.reduce((a, b) => b.at >= a.at ? b : a) : here[0] ?? null;
}
