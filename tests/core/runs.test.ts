import { expect, test } from 'vitest';
import { earlierReceipts } from '../../src/core/receipts';
import { compareRuns } from '../../src/core/runs';
import type { Line } from '../../src/types';
import { item, line, list } from '../make';

const c = { items: [item({ id: 'pork' }), item({ id: 'baboy', mergedInto: 'pork' })], kinds: [] };
const got = (itemId: string, bought: number, paid: number | null, o: Partial<Line> = {}) =>
  line({ itemId, bought, paid, ticked: true, ...o });
const run = (...lines: Line[]) => list({ finished: true, lines });
const piece = { unit: 'piece' as const };
const ids = (rows: { itemId: string }[]) => rows.map(r => r.itemId);

test('matches the design example', () => {
  const r = compareRuns(
    run(got('pork', 1.2, 43800), got('rice', 5, 24000), got('eggs', 12, 9600, piece), got('soap', 1, 3800, piece)),
    run(got('pork', 1, 38000), got('rice', 5, 23000), got('eggs', 12, 9600, piece), got('onions', 0.5, 3400)), c);
  expect(r).toMatchObject({ counted: true, diff: 7200, amounts: 7600, items: 400, prices: -800, notCounted: [] });
  expect(r.changed.map(x => [x.itemId, Math.round(x.now), Math.round(x.before)])).toEqual([['pork', 36500, 38000], ['rice', 4800, 4600]]);
  expect([ids(r.onlyNow), ids(r.onlyBefore)]).toEqual([['soap'], ['onions']]);
});

test('buying more at the same price is not a price change', () => {
  expect(compareRuns(run(got('rice', 10, 48000)), run(got('rice', 5, 24000)), c)).toMatchObject({ diff: 24000, amounts: 24000, prices: 0, changed: [] });
});

test('the parts add up when prices do not divide evenly', () => {
  const r = compareRuns(run(got('a', 3, 10000), got('b', 7, 9999)), run(got('a', 7, 20001), got('b', 3, 5000)), c);
  expect(r.amounts + r.items + r.prices).toBe(r.diff);
  expect([r.amounts, r.prices].every(Number.isInteger)).toBe(true);
});

test('a blank price on either receipt leaves the item out, and names it once', () => {
  const r = compareRuns(run(got('pork', 1, null), got('rice', 1, 5000)), run(got('pork', 1, 38000), got('rice', 1, 4800)), c);
  expect(r).toMatchObject({ counted: true, diff: 200 });
  expect(ids(r.notCounted)).toEqual(['pork']);
  expect(compareRuns(run(got('pork', 1, null)), run(got('pork', 1, 38000)), c)).toMatchObject({ counted: false, diff: 0 });
});

test('an item bought twice is one item at the average price', () => {
  const r = compareRuns(run(got('pork', 1, 36000), got('pork', 1, 40000)), run(got('pork', 2, 76000)), c);
  expect(r).toMatchObject({ diff: 0, amounts: 0, prices: 0, changed: [] });
});

test('merged names and other units of the same type match; other types and kinds do not', () => {
  expect(compareRuns(run(got('baboy', 500, 19000, { unit: 'g' })), run(got('pork', 0.5, 19000)), c)).toMatchObject({ onlyNow: [], onlyBefore: [], changed: [] });
  expect(ids(compareRuns(run(got('eggs', 1, 20000)), run(got('eggs', 12, 9600, piece)), c).onlyNow)).toEqual(['eggs']);
  expect(ids(compareRuns(run(got('pork', 1, 100, { kindId: 'ribs' })), run(got('pork', 1, 100)), c).onlyNow)).toEqual(['pork']);
});

test('on the same day, the receipt saved first is the earlier one', () => {
  const at = (id: string, time: string) => list({ id, finished: true, updatedAt: `2026-12-25T${time}:00Z` });
  const all = [at('noon', '12:00'), at('six', '06:00'), at('nine', '09:00')];
  expect(earlierReceipts(all, all[0]).map(r => r.id)).toEqual(['nine', 'six']);
  expect(earlierReceipts(all, all[1])).toEqual([]);
});
