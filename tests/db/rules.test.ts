import { today } from '../../src/core/dates';
import { finish } from '../../src/core/receipts';
import { toBase, unitType } from '../../src/core/units';
import { UNITS } from '../../src/i18n/units';
import type { Line, ShoppingList } from '../../src/types';
import { item, kind, line, list, shop, stall } from '../make';
import { db, idOf, rpc, user } from './harness';

const A = await user(), B = await user(), C = await user();
const pork = await idOf('items', 'Pork');
const placeId = await rpc(A, 'add_place', stall());
const priced = (o: Partial<Line> = {}) => line({ itemId: pork, placeId, bought: 1.2, paid: 43800, ticked: true, ...o });
const receipt = (...lines: Line[]) => list({ finished: true, lines: lines.length ? lines : [priced()] });
const prices = async () => (await rpc(null, 'catalog')).prices;
const LATER = '2026-12-25T01:00:00.000Z';

beforeEach(async () => { await db.exec('delete from lists'); });

test('sending the same receipt twice keeps one', async () => {
  const r = receipt(priced(), priced());
  expect(await rpc(A, 'save_list', r)).toEqual({ held: 0 });
  expect(await rpc(A, 'save_list', r)).toEqual({ held: 0 });
  expect(await rpc(A, 'my_lists')).toEqual([r]);
});

test('an older copy never replaces a newer one', async () => {
  const r = receipt();
  await rpc(A, 'save_list', { ...r, updatedAt: LATER });
  await rpc(A, 'save_list', { ...r, lines: [] });
  expect((await rpc(A, 'my_lists'))[0].lines).toEqual(r.lines);
});

test('a merged open list with the same updatedAt and more lines is saved', async () => {
  const l = list({ lines: [line({ itemId: pork })] });
  await rpc(A, 'save_list', l);
  const merged = { ...l, lines: [...l.lines, line({ itemId: pork })] };
  await rpc(A, 'save_list', merged);
  expect(await rpc(A, 'my_lists')).toEqual([merged]);
});

test('a finished receipt is never reopened by a phone that still has it as the open list', async () => {
  const r = receipt();
  await rpc(A, 'save_list', r);
  expect(await rpc(A, 'save_list', { ...r, finished: false, updatedAt: LATER, lines: [] })).toEqual({ held: 0, ignored: true });
  expect(await rpc(A, 'my_lists')).toEqual([r]);
  const edited = { ...r, updatedAt: LATER, lines: [{ ...r.lines[0], paid: 40000 }] };
  await rpc(A, 'save_list', edited);
  expect(await rpc(A, 'my_lists')).toEqual([edited]);
});

test('a receipt and the open list it came from are both saved, in either order', async () => {
  for (const receiptFirst of [true, false]) {
    const open = list({ lines: [priced(), line({ itemId: pork })] });
    await rpc(A, 'save_list', open);
    const { receipt: r, next } = finish(open, true, new Date());
    for (const l of receiptFirst ? [r, next] : [next, r]) await rpc(A, 'save_list', l);
    const saved = await rpc(A, 'my_lists');
    expect(saved.find((l: ShoppingList) => l.id === r.id).lines).toEqual(r.lines);
    expect(saved.find((l: ShoppingList) => l.id === next.id).lines).toEqual(next.lines);
    await db.exec('delete from lists');
  }
});

test('private and unfinished lists share nothing', async () => {
  await rpc(A, 'save_list', { ...receipt(), shared: false });
  await rpc(A, 'save_list', { ...receipt(), finished: false });
  expect(await prices()).toEqual([]);
});

test('making a shared receipt private takes its price away', async () => {
  const r = receipt();
  await rpc(A, 'save_list', r);
  await rpc(A, 'save_list', { ...r, shared: false, updatedAt: LATER });
  expect(await prices()).toEqual([]);
});

test('fixing a receipt fixes the price; deleting removes it', async () => {
  const r = receipt();
  await rpc(A, 'save_list', r);
  expect(await prices()).toMatchObject([{ paid: 43800 }]);
  await rpc(A, 'save_list', { ...r, updatedAt: LATER, lines: [{ ...r.lines[0], paid: 40000 }] });
  expect(await prices()).toMatchObject([{ lineId: r.lines[0].id, paid: 40000 }]);
  await rpc(A, 'delete_list', r.id);
  expect(await prices()).toEqual([]);
});

test('the newest bought date is the price used, per kind of unit', async () => {
  await rpc(A, 'save_list', { ...receipt(priced({ paid: 100 })), date: '2026-12-24' });
  await rpc(B, 'save_list', { ...receipt(priced({ paid: 200, bought: 1200, unit: 'g' }), priced({ paid: 300, unit: 'pile' })), date: '2026-12-25' });
  await rpc(C, 'save_list', { ...receipt(priced({ paid: 400 })), date: '2026-12-23' });
  expect((await prices()).map((p: any) => p.paid).sort()).toEqual([200, 300]);
});

test.each(UNITS)('the database and the app agree on %s', async unit => {
  const { rows } = await db.query<{ type: string; size: number }>('select unit_type($1) as type, unit_size($1) as size', [unit]);
  expect(rows).toEqual([{ type: unitType(unit), size: toBase(1, unit).amount }]);
});

test('a future date becomes today', async () => {
  await rpc(A, 'save_list', { ...receipt(), date: '2999-01-01' });
  expect((await rpc(A, 'my_lists'))[0].date).toBe(today());
});

test('the 101st price is kept on the receipt but not shared', async () => {
  const r = receipt(...Array.from({ length: 101 }, () => priced()));
  expect(await rpc(A, 'save_list', r)).toEqual({ held: 1 });
  expect((await db.query('select 1 from lines where shared_on is not null')).rows).toHaveLength(100);
  expect((await rpc(A, 'my_lists'))[0].lines).toHaveLength(101);
  expect(await rpc(A, 'save_list', receipt())).toEqual({ held: 1 }); // the limit is per person, not per receipt
  expect(await rpc(B, 'save_list', receipt())).toEqual({ held: 0 });
  await db.exec('update lines set shared_on = shared_on - 1');
  expect(await rpc(A, 'save_list', r)).toEqual({ held: 0 }); // a new day
});

test('two people hide a price, one person twice does not', async () => {
  const r = receipt();
  await rpc(A, 'save_list', r);
  await rpc(B, 'report_price', r.lines[0].id);
  await rpc(B, 'report_price', r.lines[0].id);
  expect(await prices()).toHaveLength(1);
  await rpc(C, 'report_price', r.lines[0].id);
  expect(await prices()).toEqual([]);
});

test('reporting a private or unknown line says nothing and stores nothing', async () => {
  const r = { ...receipt(), shared: false };
  await rpc(A, 'save_list', r);
  await rpc(B, 'report_price', r.lines[0].id);
  await rpc(B, 'report_price', crypto.randomUUID());
  expect((await db.query('select 1 from price_reports')).rows).toEqual([]);
});

test('a shop 2,900 m away is accepted, 3,100 m is refused', async () => {
  const north = (m: number) => 10.3 + m / 111_195; // metres in one degree of latitude
  expect(await rpc(A, 'add_place', shop({ label: 'Near', lat: north(2900) }))).toMatch(/^[0-9a-f-]{36}$/);
  await expect(rpc(A, 'add_place', shop({ label: 'Far', lat: north(3100) }))).rejects.toThrow('too far');
  await expect(rpc(A, 'add_place', shop({ label: 'No pin', lat: null }))).rejects.toThrow('too far');
});

test('adding " PORK " returns the existing pork id', async () => {
  expect(await rpc(A, 'add_item', item({ names: { en: ' PORK ' } }), 'en')).toBe(pork);
  expect(await rpc(A, 'add_item', item({ names: { ceb: 'baboy' } }), 'ceb')).toBe(pork);
});

test('a new item, kind and stall are added once, unreviewed, with the phone id', async () => {
  const i = item({ names: { ceb: ' Kinilaw  mix ' } });
  expect(await rpc(A, 'add_item', i, 'ceb')).toBe(i.id);
  expect(await rpc(B, 'add_item', item({ names: { en: 'kinilaw mix' } }), 'en')).toBe(i.id);
  const k = kind({ itemId: i.id, names: { en: 'Spicy' } });
  expect(await rpc(A, 'add_kind', k)).toBe(k.id);
  expect(await rpc(B, 'add_kind', kind({ itemId: i.id, names: { ceb: ' SPICY' } }))).toBe(k.id);
  expect(await rpc(A, 'add_place', stall({ label: 'stall 9 ' }))).toBe(placeId);
  expect(await rpc(A, 'add_place', stall({ section: 'Fish' }))).not.toBe(placeId); // Stall 9 in another section
  const c = await rpc(null, 'catalog');
  expect(c.items.find((x: any) => x.id === i.id)).toEqual({ ...i, names: { ceb: 'Kinilaw mix' } });
  expect(c.kinds.find((x: any) => x.id === k.id)).toEqual(k);
  expect((await db.query('select reviewed from items where id = $1', [i.id])).rows).toEqual([{ reviewed: false }]);
});

test('an added item whose reply was lost keeps one id, even if renamed since', async () => {
  const i = item({ names: { en: 'Sampel' } });
  await rpc(A, 'add_item', i, 'en');
  await db.query(`update items set names = '{"en":"Sample"}' where id = $1`, [i.id]);
  expect(await rpc(A, 'add_item', i, 'en')).toBe(i.id);
});

describe('a missing name', () => {
  const names = async (id: string) => {
    const c = await rpc(null, 'catalog');
    return [...c.items, ...c.kinds].find((x: any) => x.id === id).names;
  };
  const add = (en: string) => rpc(A, 'add_item', item({ names: { en } }), 'en');

  test('can be filled in by anyone signed in, for an item or a kind', async () => {
    const id = await add('Durian');
    await rpc(B, 'add_names', 'item', id, { fil: '  Duryan ', ceb: ' ' });
    expect(await names(id)).toEqual({ en: 'Durian', fil: 'Duryan' });
    const k = await rpc(A, 'add_kind', kind({ itemId: id, names: { en: 'Native' } }));
    await rpc(B, 'add_names', 'kind', k, { ceb: 'Lumad' });
    expect(await names(k)).toEqual({ en: 'Native', ceb: 'Lumad' });
  });

  test('is taken by the first one, and a name that is there never changes', async () => {
    const id = await add('Rambutan');
    await rpc(A, 'add_names', 'item', id, { fil: 'Una' });
    await rpc(B, 'add_names', 'item', id, { en: 'Rude', fil: 'Rude', ceb: 'Usa' });
    expect(await names(id)).toEqual({ en: 'Rambutan', fil: 'Una', ceb: 'Usa' });
  });

  test('is refused from visitors, for places, in other languages and when too long', async () => {
    const id = await add('Lanzones');
    await expect(rpc(null, 'add_names', 'item', id, { fil: 'Lansones' })).rejects.toThrow('permission denied');
    await expect(rpc(A, 'add_names', 'place', placeId, { fil: 'Puwesto' })).rejects.toThrow('unknown type');
    await expect(rpc(A, 'add_names', 'item', id, { fr: 'Fruit' })).rejects.toThrow('violates');
    await expect(rpc(A, 'add_names', 'item', id, { fil: 'x'.repeat(61) })).rejects.toThrow('violates');
    expect(await names(id)).toEqual({ en: 'Lanzones' });
  });
});

test('a list holds at most 300 lines', async () => {
  const lines = Array.from({ length: 301 }, () => line({ itemId: pork }));
  await expect(rpc(A, 'save_list', list({ lines }))).rejects.toThrow('too many lines');
  await rpc(A, 'save_list', list({ lines: lines.slice(1) }));
});

test('a person keeps at most 2000 lists, and can still edit them', async () => {
  const l = list();
  await rpc(A, 'save_list', l);
  await db.query(`insert into lists select gen_random_uuid(), $1, '2026-12-25', false, false, now() from generate_series(1, 1999)`, [A]);
  await expect(rpc(A, 'save_list', list())).rejects.toThrow('too many lists');
  await rpc(A, 'save_list', { ...l, updatedAt: LATER, shared: false });
  await rpc(B, 'save_list', list());
});

test('a person adds at most 50 names and places a day; existing ones and the owner do not count', async () => {
  const D = await user(), OWNER = await user();
  await db.query('insert into app_owner values ($1)', [OWNER]);
  const add = (who: string, en: string) => rpc(who, 'add_item', item({ names: { en } }), 'en');
  const itemId = await add(D, 'Limit item');
  await rpc(D, 'add_kind', kind({ itemId }));
  for (let n = 3; n <= 50; n++) await rpc(D, 'add_place', stall({ label: `Limit ${n}` }));
  await expect(add(D, 'One more')).rejects.toThrow('daily limit');
  await expect(rpc(D, 'add_kind', kind({ itemId, names: { en: 'More' } }))).rejects.toThrow('daily limit');
  await expect(rpc(D, 'add_place', stall({ label: 'More' }))).rejects.toThrow('daily limit');
  expect(await add(D, 'pork')).toBe(pork);
  await db.query('update app_owner set user_id = $1', [D]);
  await add(D, 'Owner extra');
  await db.query('delete from app_owner');
  await db.query('update places set added_on = added_on - 1 where added_by = $1', [D]);
  await add(D, 'Next day');
});

test('a person reports at most 30 prices a day; repeats do not count', async () => {
  const r = receipt(...Array.from({ length: 31 }, () => priced()));
  await rpc(A, 'save_list', r);
  for (const l of r.lines.slice(0, 30)) await rpc(B, 'report_price', l.id);
  await rpc(B, 'report_price', r.lines[0].id);
  await expect(rpc(B, 'report_price', r.lines[30].id)).rejects.toThrow('daily limit');
  await rpc(C, 'report_price', r.lines[30].id);
  await db.exec('update price_reports set reported_on = reported_on - 1');
  await rpc(B, 'report_price', r.lines[30].id);
});

const sugarKind = await idOf('kinds', 'White sugar');
test.each<[string, string, ...unknown[]]>([
  ['a blank name', 'add_item', item({ names: { en: '  ' } }), 'en'],
  ['a 61-letter name', 'add_item', item({ names: { en: 'x'.repeat(61) } }), 'en'],
  ['an unknown language', 'add_item', item({ names: { xx: 'Thing' } as any }), 'xx'],
  ['a stall without a section', 'add_place', stall({ label: 'New', section: null })],
  ['a stall in an unknown section', 'add_place', stall({ label: 'New', section: 'Moon' })],
  ['a time that never comes', 'save_list', { ...receipt(), updatedAt: 'infinity' }],
  ['a time two days ahead', 'save_list', { ...receipt(), updatedAt: new Date(Date.now() + 2 * 86_400_000).toISOString() }],
  ['an amount that is not a number', 'save_list', receipt(priced({ bought: 'NaN' as any }))],
  ['a date before time', 'save_list', { ...receipt(), date: '-infinity' }],
  ['a pin a full turn away', 'add_place', shop({ label: 'Round', lng: 123.9 + 360 })],
  ['a list without lines', 'save_list', { ...receipt(), lines: undefined }],
  ['a price of zero', 'save_list', receipt(priced({ paid: 0 }))],
  ['an unknown unit', 'save_list', receipt(priced({ unit: 'sack' as any }))],
  ['a kind of another item', 'save_list', receipt(priced({ kindId: sugarKind }))],
])('refuses %s', async (_, fn, ...args) => {
  await expect(rpc(A, fn, ...args)).rejects.toThrow(/violates|another|unknown section|in the future/);
});
