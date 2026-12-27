import type { AppState, Catalog, Line, ShoppingList } from '../types';
import { today, weekStart } from './dates';
import { resolve } from './names';
import { unitPrice } from './prices';
import { toBase, unitType } from './units';

const emptyList = (shared: boolean, now: Date): ShoppingList =>
  ({ id: crypto.randomUUID(), date: today(now), shared, finished: false, lines: [], updatedAt: now.toISOString(), dirty: true });

// A line id belongs to one list on the server, so a line that changes list needs a new one.
const moved = (lines: Line[]): Line[] => lines.map(l => ({ ...l, id: crypto.randomUUID() }));

/** A new empty list is not yet in the state: save it with the first change. */
export const openList = (s: AppState): ShoppingList =>
  s.lists.find(l => !l.finished) ?? emptyList(s.accountId !== null, new Date());

export const isListEmpty = (s: AppState): boolean => !s.lists.some(l => !l.finished && l.lines.length > 0);

/** The receipt gets the new id: another phone may still be changing the open list, and must not replace the receipt. */
export function finish(l: ShoppingList, signedIn: boolean, now: Date): { receipt: ShoppingList; next: ShoppingList } {
  return {
    receipt: { ...emptyList(signedIn, now), finished: true, lines: moved(l.lines.filter(x => x.ticked)) },
    next: { ...emptyList(signedIn, now), id: l.id, lines: l.lines.filter(x => !x.ticked).map(x => ({ ...x, placeId: null })) },
  };
}

/** Whether losing this phone would lose a receipt, or a change to one. */
export const hasUnsavedReceipt = (s: AppState): boolean => s.lists.some(l => l.finished && (s.accountId === null || l.dirty));

export const total = (l: Pick<ShoppingList, 'lines'>): number => l.lines.reduce((sum, x) => sum + (x.paid ?? 0), 0);

export const weekTotal = (receipts: ShoppingList[], date: string): number =>
  receipts.filter(r => r.finished && weekStart(r.date) === weekStart(date)).reduce((sum, r) => sum + total(r), 0);

/** By 'YYYY-MM', newest first. This month is always there, even at 0. */
export function monthTotals(receipts: ShoppingList[], today: string): { month: string; total: number }[] {
  const totals = new Map([[today.slice(0, 7), 0]]);
  for (const r of receipts) {
    const month = r.date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + total(r));
  }
  return [...totals].map(([month, total]) => ({ month, total })).sort((a, b) => b.month.localeCompare(a.month));
}

/** Puts what was bought on the open list: no price, because it may have changed, and no tick, because that starts a shopping day. */
export function buyAgain(open: ShoppingList, receipt: ShoppingList, c: Pick<Catalog, 'items' | 'kinds' | 'places'>): ShoppingList {
  const what = (l: Line) => JSON.stringify([resolve(l.itemId, c.items), l.kindId && resolve(l.kindId, c.kinds)]);
  const onList = new Set(open.lines.map(what)); // as it is now, so an item on the receipt twice is added twice
  const shown = (placeId: string) => c.places.find(p => p.id === resolve(placeId, c.places) && !p.hidden)?.id ?? null;
  const again = receipt.lines.filter(l => !onList.has(what(l))).map(l => (
    { ...l, wanted: l.bought ?? l.wanted, bought: null, paid: null, placeId: l.placeId && shown(l.placeId), ticked: false }));
  return { ...open, lines: [...open.lines, ...moved(again)] };
}

/** Finished receipts before this one, newest first. On the same day, the one saved first is the earlier one. */
export function earlierReceipts(receipts: ShoppingList[], before: ShoppingList): ShoppingList[] {
  const age = (a: ShoppingList, b: ShoppingList) => a.date.localeCompare(b.date) || Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
  return receipts.filter(r => r.finished && r.id !== before.id && age(r, before) < 0).sort((a, b) => age(b, a));
}

/** Unit price of this item on the latest receipt before `before`. No kind means any kind, as in `usual`. */
export function lastPaid(receipts: ShoppingList[], l: Line, before: ShoppingList): number | null {
  for (const r of earlierReceipts(receipts, before)) {
    for (const x of r.lines) {
      if (x.itemId === l.itemId && (!l.kindId || x.kindId === l.kindId) && unitType(x.unit) === unitType(l.unit) && x.bought && x.paid)
        return unitPrice({ amount: x.bought, unit: x.unit, paid: x.paid });
    }
  }
  return null;
}

/** How much less than last time was paid for the things bought before. Below zero: more. */
export const savedSinceLast = (receipts: ShoppingList[], r: ShoppingList): number => r.lines.reduce((sum, l) => {
  const last = l.bought && l.paid ? lastPaid(receipts, l, r) : null;
  return last === null ? sum : sum + last * toBase(l.bought!, l.unit).amount - l.paid!;
}, 0);

/** The most recently changed open list takes the lines of the others. */
export function mergeOpen(lists: ShoppingList[]): { lists: ShoppingList[]; removedIds: string[] } {
  const [keep, ...rest] = lists.filter(l => !l.finished).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  if (!rest.length) return { lists, removedIds: [] };
  const merged = { ...keep, lines: [...keep.lines, ...moved(rest.flatMap(l => l.lines))], dirty: true };
  return {
    lists: lists.filter(l => !rest.includes(l)).map(l => l === keep ? merged : l),
    removedIds: rest.map(l => l.id),
  };
}
