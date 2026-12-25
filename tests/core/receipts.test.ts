import { expect, test } from 'vitest';
import { finish, lastPaid, mergeOpen, openList, total, weekTotal } from '../../src/core/receipts';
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

test('ticked lines become the receipt, the rest move to a new list with new ids', () => {
  const l = list({ date: '2026-12-20', lines: [line({ id: 'a', ticked: true }), line({ id: 'b' })] });
  const { receipt: r, next } = finish(l, true, NOW);
  expect(r.id).toBe(l.id);
  expect(r.lines.map(x => x.id)).toEqual(['a']);
  expect(r).toMatchObject({ finished: true, dirty: true, date: '2026-12-25', updatedAt: NOW.toISOString() });
  expect(next).toMatchObject({ finished: false, dirty: true, date: '2026-12-25' });
  expect(next.lines).toHaveLength(1);
  expect(next.lines[0].id).not.toBe('b');
  expect(next.id).not.toBe(r.id);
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
