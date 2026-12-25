import type { Catalog, Line, ShoppingList, Unit } from '../types';
import { resolve } from './names';
import { toBase } from './units';

type Known = Pick<Catalog, 'items' | 'kinds'>;

export interface RunItem { itemId: string; kindId: string | null; unit: Unit } // merged ids followed
export interface RunChange extends RunItem { now: number; before: number } // centavos per kilo, litre, piece...
export interface RunComparison {
  counted: boolean; // false when blank prices leave nothing to compare
  diff: number; amounts: number; items: number; prices: number; // centavos; the last three add up to diff
  changed: RunChange[]; // on both, and the price differs by a centavo or more
  onlyNow: RunItem[]; onlyBefore: RunItem[]; notCounted: RunItem[];
}

interface Group extends RunItem { amount: number; paid: number; blank: boolean }

/** One group per item, kind and unit type, because only those prices compare. */
function grouped(lines: Line[], c: Known): Map<string, Group> {
  const groups = new Map<string, Group>();
  for (const l of lines) {
    const itemId = resolve(l.itemId, c.items);
    const kindId = l.kindId && resolve(l.kindId, c.kinds);
    const { type, amount } = toBase(l.bought ?? 0, l.unit);
    const key = JSON.stringify([itemId, kindId, type]);
    const g = groups.get(key) ?? { itemId, kindId, unit: l.unit, amount: 0, paid: 0, blank: false };
    groups.set(key, { ...g, amount: g.amount + amount, paid: g.paid + (l.paid ?? 0), blank: g.blank || !l.bought || !l.paid });
  }
  return groups;
}

/** Why one run cost more or less than an earlier one. */
export function compareRuns(now: ShoppingList, before: ShoppingList, c: Known): RunComparison {
  const [a, b] = [grouped(now.lines, c), grouped(before.lines, c)];
  const r: RunComparison = { counted: false, diff: 0, amounts: 0, items: 0, prices: 0, changed: [], onlyNow: [], onlyBefore: [], notCounted: [] };
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(key), b.get(key)];
    const { itemId, kindId, unit } = (x ?? y)!;
    if (x?.blank || y?.blank) {
      r.notCounted.push({ itemId, kindId, unit });
      continue;
    }
    const diff = (x?.paid ?? 0) - (y?.paid ?? 0);
    r.counted = true;
    r.diff += diff;
    if (!x || !y) {
      r.items += diff;
      (x ? r.onlyNow : r.onlyBefore).push({ itemId, kindId, unit });
      continue;
    }
    const [nowEach, beforeEach] = [x.paid / x.amount, y.paid / y.amount];
    const prices = Math.round((nowEach - beforeEach) * x.amount);
    r.prices += prices;
    r.amounts += diff - prices; // the rest, so the parts always add up
    if (Math.abs(nowEach - beforeEach) >= 1) r.changed.push({ itemId, kindId, unit, now: nowEach, before: beforeEach });
  }
  return r;
}
