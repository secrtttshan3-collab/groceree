import type { AppState, Item, Kind, Line, Place, Price, ShoppingList, Unit } from '../src/types';

const id = () => crypto.randomUUID();
const shared = () => ({ id: id(), mergedInto: null, hidden: false });

export const item = (o: Partial<Item> = {}): Item =>
  ({ ...shared(), names: { en: 'Pork' }, aliases: [], type: 'fresh', usualUnit: 'kg', ...o });

export const kind = (o: Partial<Kind> = {}): Kind =>
  ({ ...shared(), itemId: id(), names: { en: 'Belly' }, ...o });

export const stall = (o: Partial<Place> = {}): Place =>
  ({ ...shared(), type: 'stall', label: 'Stall 9', section: 'Meat', lat: null, lng: null, ...o });

export const shop = (o: Partial<Place> = {}): Place =>
  ({ ...shared(), type: 'shop', label: 'Shop A', section: null, lat: 10.3, lng: 123.9, ...o });

export const line = (o: Partial<Line> = {}): Line =>
  ({ id: id(), itemId: id(), kindId: null, wanted: 1, unit: 'kg', bought: null, paid: null, placeId: null, ticked: false, ...o });

export const list = (o: Partial<ShoppingList> = {}): ShoppingList =>
  ({ id: id(), date: '2026-12-25', shared: true, finished: false, lines: [], updatedAt: '2026-12-25T00:00:00.000Z', dirty: false, ...o });

/** Enough of a JPEG for the server to take it, as base64. */
export const jpeg = (fill = 'a', bytes = 12): string => btoa('\xff\xd8\xff' + fill.repeat(bytes - 3));

export const T = '2026-12-25';

export const addDays = (date: string, n: number): string =>
  new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

export const target: { itemId: string; kindId: string | null; unit: Unit } = { itemId: 'item', kindId: null, unit: 'kg' };

// Same item, kind and place unless told otherwise, so prices compare with each other.
export const price = (o: Partial<Price> = {}): Price =>
  ({ lineId: id(), itemId: target.itemId, kindId: target.kindId, placeId: 'place', amount: 1, unit: 'kg', paid: 36500, date: T, ...o });

export const stateWith = (lists: ShoppingList[]): AppState =>
  ({ lang: 'en', accountId: null, catalog: null, catalogAt: null, lists, newItems: [], newKinds: [], newPlaces: [], newNames: [],
    deletedListIds: [], askToShare: false, heldCount: 0 });
