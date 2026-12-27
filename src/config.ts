import type { ItemType, UnitType } from './types';

export const EXPIRY_DAYS: Record<ItemType, number> = { fresh: 7, packaged: 30, service: 90 };
export const SHOP_RADIUS_M = 3000;
export const REFRESH_MS = 5 * 60_000; // a change is sent at once, but all prices are fetched again only when older than this: mobile data costs money
export const DAILY_PRICE_LIMIT = 100;
export const REPORTERS_TO_HIDE = 2;
export const USUAL_PRICE_MIN = 3;
export const BULK: Partial<Record<UnitType, number>> = { kilo: 10, litre: 10, piece: 24 }; // a price for this much or more, like a sack, counts only for someone who wants as much
export const WALK_M = 500; // a stop farther than this from the last one needs a ride
export const RIDE_COST = 2000; // centavos, one jeepney or tricycle ride: a farther stop must save more than this
export const TIP_MIN_SAVING = 100; // centavos
export const PHOTO_MAX_SIDE = 800; // pixels
export const PHOTO_MAX_BYTES = 150 * 1024; // the server refuses more
export const RANKS = [[200, 'rankExpert'], [50, 'rankSuki'], [10, 'rankSpotter'], [0, 'rankNew']] as const; // points needed, highest first
// Free map pictures, not for heavy use: change both lines to switch supplier, and the privacy notice with them.
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_CREDIT = '© OpenStreetMap contributors';
export const CONTACT = 'CHANGE-ME@example.com'; // the owner fills this in before launch; shown in the privacy notice
