import { describe, expect, test } from 'vitest';
import { cheaperPrice, compare, isCurrent, isOdd, knownPrices, latest, newest, unitPrice, usual } from '../../src/core/prices';
import type { Line, Price } from '../../src/types';
import { addDays, item, kind, line, list, price, stall, stateWith, T, target } from '../make';

test('half a kilo for 190 is 380 a kilo', () => expect(unitPrice({ amount: 500, unit: 'g', paid: 19000 })).toBeCloseTo(38000));

test.each([['fresh', 7], ['packaged', 30], ['service', 90]] as const)('%s lasts %i days', (type, d) => {
  expect(isCurrent(price({ date: addDays(T, -d) }), type, T)).toBe(true);
  expect(isCurrent(price({ date: addDays(T, -d - 1) }), type, T)).toBe(false);
});

test('newest bought date wins; kilos and bundles stay separate', () => {
  const r = newest([price({ lineId: 'a', date: '2026-12-20' }), price({ lineId: 'b', date: '2026-12-24' }), price({ lineId: 'c', unit: 'bundle' })]);
  expect(r.map(p => p.lineId).sort()).toEqual(['b', 'c']);
});

describe('known prices', () => {
  const bought = { bought: 1, paid: 36500, placeId: 's9', ticked: true };

  test('a shopper without an account can plan from their own receipts', () => {
    const s = stateWith([list({ finished: true, shared: false, lines: [line({ id: 'mine', ...bought })] })]);
    expect(knownPrices(s).map(p => p.lineId)).toEqual(['mine']);
  });

  test('unfinished lists and incomplete lines are not prices', () => {
    const s = stateWith([
      list({ finished: false, lines: [line(bought)] }),
      list({ finished: true, lines: [line({ ...bought, paid: null }), line({ ...bought, bought: null }), line({ ...bought, placeId: null })] }),
    ]);
    expect(knownPrices(s)).toEqual([]);
  });

  test('the local copy of a shared line wins', () => {
    const s = stateWith([list({ finished: true, lines: [line({ id: 'x', ...bought, paid: 100 })] })]);
    s.catalog = { market: { name: 'M', lat: 0, lng: 0, sections: [] }, items: [], kinds: [], places: [], prices: [price({ lineId: 'x', paid: 999 })] };
    expect(knownPrices(s).map(p => p.paid)).toEqual([100]);
  });

  test('merged items, kinds and places count for the survivor', () => {
    const s = stateWith([list({ finished: true, lines: [line({ id: 'x', ...bought, itemId: 'i1', kindId: 'k1', placeId: 's1' })] })]);
    s.catalog = {
      market: { name: 'M', lat: 0, lng: 0, sections: [] },
      items: [item({ id: 'i1', mergedInto: 'i2' })], kinds: [kind({ id: 'k1', mergedInto: 'k2' })], places: [stall({ id: 's1', mergedInto: 's2' })],
      prices: [price({ lineId: 'y', itemId: 'i1', kindId: 'k1', placeId: 's1', date: addDays(T, -1) })],
    };
    expect(knownPrices(s)).toMatchObject([{ lineId: 'x', itemId: 'i2', kindId: 'k2', placeId: 's2' }]);
  });
});

test('usual price is the middle one and needs three', () => {
  const at = (paid: number, placeId: string) => price({ paid, placeId, amount: 1, unit: 'kg' });
  expect(usual([at(300, 'a'), at(400, 'b')], target, 'fresh', T)).toBeNull();
  expect(usual([at(300, 'a'), at(400, 'b'), at(900, 'c')], target, 'fresh', T)).toBe(400);
  expect(usual([at(300, 'a'), at(400, 'b'), at(500, 'c'), at(900, 'd')], target, 'fresh', T)).toBe(450);
});

test('any kind counts every kind; a named kind counts only itself', () => {
  const rows = [price({ paid: 300 }), price({ paid: 400, kindId: 'belly' }), price({ paid: 500, kindId: 'belly' })];
  expect(usual(rows, target, 'fresh', T)).toBe(400);
  expect(usual(rows, { ...target, kindId: 'belly' }, 'fresh', T)).toBeNull();
});

const mine = (o: Partial<Line> = {}) => line({ itemId: 'item', bought: 2, paid: 80000, placeId: 'here', ...o }); // ₱400 per kilo
const there = (o: Partial<Price> = {}) => price({ placeId: 'there', paid: 38000, ...o });
const tip = (prices: Price[], l = mine(), date = T) => cheaperPrice(prices, l, date, 'fresh', T);

test('the cheapest other place wins, and the saving is for the amount bought', () => {
  const best = there({ placeId: 'best', paid: 37000 });
  expect(tip([there(), best])).toEqual({ price: best, saves: 6000 });
});

test('no tip from the same place, another item, another unit type, an expired price or an equal one', () => {
  for (const p of [there({ placeId: 'here' }), there({ itemId: 'other' }), there({ unit: 'piece' }), there({ date: addDays(T, -8) }), there({ paid: 40000 })])
    expect(tip([p])).toBeNull();
});

test('a cheaper similar kind is offered without a saving, and only after the same kind', () => {
  const ribs = there({ kindId: 'ribs', paid: 32000, placeId: 'here' }); // another kind at the same place is still news
  expect(tip([ribs])).toEqual({ price: ribs, saves: null });
  expect(tip([ribs, there()])).toMatchObject({ saves: 4000 });
  expect(tip([there()], mine({ kindId: 'belly' }))).toMatchObject({ saves: null }); // no kind is not the same kind
  expect(tip([there({ kindId: 'ribs', paid: 41000 })])).toBeNull();
});

test('no tip for a saving under ₱1, a blank price, a bundle, or an old receipt', () => {
  expect(tip([there({ paid: 39951 })])).toBeNull();
  expect(tip([there()], mine({ paid: null }))).toBeNull();
  expect(tip([there({ unit: 'bundle' })], mine({ unit: 'bundle' }))).toBeNull();
  expect(tip([there()], mine(), addDays(T, -8))).toBeNull();
});

test('odd means under half or over double', () => {
  expect([199, 200, 800, 801].map(p => isOdd(p, 400))).toEqual([true, false, false, true]);
  expect(isOdd(5, null)).toBe(false);
});

test('compare lists current prices cheapest first, then old ones', () => {
  const rows = compare('pork', [price({ itemId: 'pork', lineId: 'old', paid: 100, date: '2026-01-01' }),
    price({ itemId: 'pork', lineId: 'dear', paid: 400, placeId: 'b', date: T }), price({ itemId: 'pork', lineId: 'cheap', paid: 300, placeId: 'c', date: T })], 'fresh', T);
  expect(rows.map(r => [r.price.lineId, r.old])).toEqual([['cheap', false], ['dear', false], ['old', true]]);
});

test('latest: one for each item, newest first, and the cheapest of the same day', () => {
  const rows = [price({ lineId: 'old', itemId: 'a', paid: 100, date: addDays(T, -1) }), price({ lineId: 'dear', itemId: 'a', paid: 300 }),
    price({ lineId: 'cheap', itemId: 'a', paid: 500, amount: 2 }), price({ lineId: 'b', itemId: 'b', date: addDays(T, -3) })];
  expect(latest(rows).map(p => p.lineId)).toEqual(['cheap', 'b']);
});

test('no tip from a sack price for a small amount, or from a likely mistake', () => {
  expect(tip([there({ amount: 25, paid: 500000 })])).toBeNull();
  expect(tip([there({ amount: 25, paid: 500000 })], mine({ bought: 25, paid: 1000000 }))).toMatchObject({ saves: 500000 });
  const usualOnes = ['a', 'b', 'c'].map(placeId => there({ placeId, paid: 41000 }));
  expect(tip([...usualOnes, there({ paid: 3800 })])).toBeNull();
});
