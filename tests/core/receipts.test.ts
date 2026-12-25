import { expect, test } from 'vitest';
import { finish, lastPaid, mergeOpen, openList, savedSinceLast, total, weekTotal } from '../../src/core/receipts';
import type { Line, ShoppingList } from '../../src/types';
import { line, list, stateWith } from '../make';

const NOW = new Date('2026-12-24T23:00:00Z'); // 7 am on the 25th in Manila

const bought = (amount: number, paid: number | null, o: Partial<Line> = {}) =>
  line({ ticked: true, bought: amount, paid, ...o });
const receipt = (date: string, lines: Line[], o: Partial<ShoppingList> = {}) =>
  list({ finished: true, date, lines, ...o });

const belly = { itemId: 'pork', kindId: 'belly' };
const bellyLine = () => bought(1.2, 43800, belly);
const designReceipt = () => receipt('2026-12-25', [bellyLine(), bought(5, 24000), bought(12, 9600, { unit: 'piece' }), bought(1, 3800, { unit: 'piece' })]);
const history = () => [
  receipt('2026-12-01', [bought(1, 38000, belly)]),
  receipt('2026-12-08', [bought(1, 30000, { itemId: 'pork', kindId: 'ribs' })]),
  receipt('2026-12-15', [bought(1, 5000, { ...belly, unit: 'bundle' })]),
];

test('ticked lines become the receipt, with ids of its own; the rest stay on the open list', () => {
  const l = list({ date: '2026-12-20', lines: [line({ id: 'a', ticked: true }), line({ id: 'b' })] });
  const { receipt: r, next } = finish(l, true, NOW);
  expect(r.id).not.toBe(l.id);
  expect(r.lines).toEqual([{ ...l.lines[0], id: expect.not.stringMatching(/^[ab]$/) }]);
  expect(r).toMatchObject({ finished: true, dirty: true, date: '2026-12-25', updatedAt: NOW.toISOString() });
  expect(next).toEqual({ ...l, date: '2026-12-25', updatedAt: NOW.toISOString(), dirty: true, lines: [l.lines[1]] });
});

test('what is left for next time forgets where this trip would have bought it', () => {
  const { receipt: r, next } = finish(list({ lines: [line({ ticked: true, placeId: 's1' }), line({ placeId: 's2' })] }), true, NOW);
  expect([r.lines[0].placeId, next.lines[0].placeId]).toEqual(['s1', null]);
});

test('shared by default only when signed in', () => {
  const l = list({ lines: [line({ ticked: true })] });
  expect(finish(l, true, NOW).receipt.shared).toBe(true);
  expect(finish(l, false, NOW).receipt.shared).toBe(false);
});

test('openList returns the unfinished list, or an empty one', () => {
  const open = list();
  expect(openList(stateWith([receipt('2026-12-25', []), open]))).toBe(open);
  expect(openList(stateWith([receipt('2026-12-25', [])]))).toMatchObject({ finished: false, lines: [], shared: false });
});

test('matches the design receipt', () => {
  const r = designReceipt();
  const earlier = receipt('2026-12-22', [bought(1, 42800)]);
  const lastWeek = receipt('2026-12-20', [bought(1, 100)]);
  expect(total(r)).toBe(81200);
  expect(weekTotal([r, earlier, lastWeek, list({ lines: [bought(1, 100)] })], '2026-12-25')).toBe(124000);
});

test('a blank price adds nothing', () => expect(total(list({ lines: [line({ paid: null })] }))).toBe(0));

test('last paid skips other kinds and units', () => {
  expect(lastPaid(history(), bellyLine(), designReceipt())).toBeCloseTo(38000);
});

test('last paid takes the latest earlier receipt, never itself or a later one', () => {
  const before = designReceipt();
  const all = [receipt('2026-12-26', [bought(1, 99900, belly)]), before, receipt('2026-12-20', [bought(2, 80000, belly)]), ...history()];
  expect(lastPaid(all, bellyLine(), before)).toBe(40000);
  expect(lastPaid([before], bellyLine(), before)).toBeNull();
});

test('two open lists from two phones become one', () => {
  const done = receipt('2026-12-25', []);
  const r = mergeOpen([done,
    list({ id: 'old', updatedAt: '2026-12-24T00:00:00Z', lines: [line({ id: 'a' })] }),
    list({ id: 'new', updatedAt: '2026-12-25T00:00:00Z', lines: [line({ id: 'b' })] })]);
  expect(r.lists.map(l => l.id)).toEqual([done.id, 'new']);
  expect(r.lists[1].dirty).toBe(true);
  expect(r.lists[1].lines).toHaveLength(2);
  expect(r.lists[1].lines.map(l => l.id)).not.toContain('a');
  expect(r.removedIds).toEqual(['old']);
});

test('one open list is left alone', () => {
  const lists = [list()];
  expect(mergeOpen(lists)).toEqual({ lists, removedIds: [] });
});

test('saved since last time: only things bought before, for the amount bought now', () => {
  expect(savedSinceLast(history(), designReceipt())).toBeCloseTo(1800); // 1.2 kg at 380, less 438
  const dearer = receipt('2026-12-25', [bought(500, 20000, { ...belly, unit: 'g' }), bought(1, null, belly)]);
  expect(savedSinceLast(history(), dearer)).toBeCloseTo(-1000); // a blank price counts for nothing
  expect(savedSinceLast([], designReceipt())).toBe(0);
});
