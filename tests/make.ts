import type { Item, Kind, Line, Place, Price, ShoppingList } from '../src/types';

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

export const price = (o: Partial<Price> = {}): Price =>
  ({ lineId: id(), itemId: id(), kindId: null, placeId: id(), amount: 1, unit: 'kg', paid: 36500, date: '2026-12-25', ...o });
