import { BULK, EXPIRY_DAYS, TIP_MIN_SAVING, USUAL_PRICE_MIN } from '../config';
import type { AppState, ItemType, Line, Price, Unit } from '../types';
import { daysBetween } from './dates';
import { resolver } from './names';
import { sizeVaries, toBase, unitType } from './units';

/** Centavos per kilo, litre, piece, bundle, pile or visit. */
export const unitPrice = (p: { amount: number; unit: Unit; paid: number }): number => p.paid / toBase(p.amount, p.unit).amount;

export const isCurrent = (p: Pick<Price, 'date'>, type: ItemType, today: string): boolean => daysBetween(p.date, today) <= EXPIRY_DAYS[type];

/** One per item, kind, unit type and place. On the same date the later entry wins. */
export function newest(prices: Price[]): Price[] {
  const best = new Map<string, Price>();
  for (const p of prices) {
    const key = JSON.stringify([p.itemId, p.kindId, unitType(p.unit), p.placeId]);
    const old = best.get(key);
    if (!old || p.date >= old.date) best.set(key, p);
  }
  return [...best.values()];
}

/** The latest price of each item, newest first. On the same day the cheapest one stands for the item. */
export function latest(prices: Price[]): Price[] {
  const first = new Map<string, Price>();
  for (const p of [...prices].sort((a, b) => b.date.localeCompare(a.date) || unitPrice(a) - unitPrice(b))) {
    if (!first.has(p.itemId)) first.set(p.itemId, p);
  }
  return [...first.values()];
}

/** Shared prices plus the shopper's own receipts, with merged ids followed. */
export function knownPrices(s: Pick<AppState, 'catalog' | 'lists' | 'newItems' | 'newKinds' | 'newPlaces'>): Price[] {
  const own = s.lists.filter(l => l.finished).flatMap(l => l.lines.flatMap(({ id, itemId, kindId, placeId, bought, unit, paid }) =>
    bought && paid && placeId ? [{ lineId: id, itemId, kindId, placeId, amount: bought, unit, paid, date: l.date }] : []));
  // Own lines go last, so they replace the shared copy of the same line.
  const byLine = new Map([...(s.catalog?.prices ?? []), ...own].map(p => [p.lineId, p]));
  const item = resolver([...(s.catalog?.items ?? []), ...s.newItems]);
  const kind = resolver([...(s.catalog?.kinds ?? []), ...s.newKinds]);
  const place = resolver([...(s.catalog?.places ?? []), ...s.newPlaces]);
  return newest([...byLine.values()].map(p => ({ ...p, itemId: item(p.itemId), kindId: p.kindId && kind(p.kindId), placeId: place(p.placeId) })));
}

/** The middle current unit price, or null with too few to say. No kind means any kind. */
export function usual(prices: Price[], target: { itemId: string; kindId: string | null; unit: Unit }, type: ItemType, today: string): number | null {
  const sorted = prices
    .filter(p => p.itemId === target.itemId && (!target.kindId || p.kindId === target.kindId)
      && unitType(p.unit) === unitType(target.unit) && isCurrent(p, type, today))
    .map(unitPrice).sort((a, b) => a - b);
  const n = sorted.length;
  return n < USUAL_PRICE_MIN ? null : (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
}

/**
 * Whether a price tells what `wanted` kilos, litres or pieces would cost: not when it is for a sack and one kilo is wanted,
 * and not when it is so low that it is likely a mistake. `prices` is what it is compared with.
 */
export function canCount(p: Price, wanted: number, prices: Price[], type: ItemType, today: string): boolean {
  const { type: per, amount } = toBase(p.amount, p.unit);
  if (amount >= (BULK[per] ?? Infinity) && amount > wanted) return false;
  const middle = usual(prices, p, type, today);
  return middle === null || unitPrice(p) >= middle / 2;
}

/**
 * The cheapest current price that beats this line's: the same kind at another place, or else another kind of the item.
 * The line's ids are already followed; `date` is the receipt's. `saves` is whole centavos for the amount bought, or null
 * for another kind, because a cheaper cut is not the same thing for less.
 */
export function cheaperPrice(prices: Price[], l: Line, date: string, type: ItemType, today: string): { price: Price; saves: number | null } | null {
  const { bought, paid } = l;
  if (!bought || !paid || sizeVaries(l.unit) || !isCurrent({ date }, type, today)) return null;
  const amount = toBase(bought, l.unit).amount;
  const saving = (p: Price) => Math.round(paid - unitPrice(p) * amount);
  const current = prices.filter(p => p.itemId === l.itemId && unitType(p.unit) === unitType(l.unit) && isCurrent(p, type, today));
  const cheaper = current.filter(p => saving(p) >= TIP_MIN_SAVING && canCount(p, amount, current, type, today))
    .sort((a, b) => unitPrice(a) - unitPrice(b));
  const same = cheaper.find(p => p.kindId === l.kindId && p.placeId !== l.placeId);
  if (same) return { price: same, saves: saving(same) };
  const other = cheaper.find(p => p.kindId !== l.kindId);
  return other ? { price: other, saves: null } : null;
}

export const isOdd = (unitPrice: number, usual: number | null): boolean =>
  usual !== null && (unitPrice < usual / 2 || unitPrice > usual * 2);

/** Current prices cheapest first, then old ones. Mixes unit types: group by unit type before comparing on screen. */
export const compare = (itemId: string, prices: Price[], type: ItemType, today: string): { price: Price; perUnit: number; old: boolean }[] =>
  prices.filter(p => p.itemId === itemId)
    .map(price => ({ price, perUnit: unitPrice(price), old: !isCurrent(price, type, today) }))
    .sort((a, b) => Number(a.old) - Number(b.old) || a.perUnit - b.perUnit);
