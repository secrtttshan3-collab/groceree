import { item, kind, line, list, stall } from '../make';
import { db, idOf, rpc, user } from './harness';

const OWNER = await user(), A = await user(), B = await user(), C = await user(), D = await user();
await db.query('insert into app_owner values ($1)', [OWNER]);
const riceId = await idOf('items', 'Rice');
const placeId = await rpc(A, 'add_place', stall());
const receiptFor = (itemId: string, kindId: string | null = null) =>
  list({ finished: true, lines: [line({ itemId, kindId, placeId, bought: 1, paid: 5000, ticked: true })] });
const catalog = () => rpc(null, 'catalog');
const find = async (what: 'items' | 'kinds' | 'places', id: string) => (await catalog())[what].find((x: any) => x.id === id);
const newItem = (en: string) => rpc(A, 'add_item', item({ names: { en } }), 'en');
const newKind = (itemId: string, en: string) => rpc(A, 'add_kind', kind({ itemId, names: { en } }));

beforeEach(async () => { await db.exec('delete from lists'); });

test('others are refused every owner function', async () => {
  expect(await rpc(OWNER, 'is_owner')).toBe(true);
  expect(await rpc(A, 'is_owner')).toBe(false);
  await expect(rpc(A, 'owner_queue')).rejects.toThrow('owner only');
  await expect(rpc(A, 'owner_rename', 'item', riceId, { en: 'X' })).rejects.toThrow('owner only');
  await expect(rpc(A, 'owner_merge', 'item', riceId, riceId)).rejects.toThrow('owner only');
  await expect(rpc(A, 'owner_set_hidden', 'item', riceId, true)).rejects.toThrow('owner only');
});

test('merge moves prices and keeps offline phones working', async () => {
  const bugasId = await newItem('Bugas nga puti');
  await rpc(B, 'save_list', receiptFor(bugasId));
  await rpc(OWNER, 'owner_merge', 'item', bugasId, riceId);
  expect((await catalog()).prices).toMatchObject([{ itemId: riceId }]);
  await db.exec('delete from lists');
  await rpc(A, 'save_list', receiptFor(bugasId));
  expect((await catalog()).prices[0].itemId).toBe(riceId);
  expect((await find('items', bugasId)).mergedInto).toBe(riceId);
});

test('merging adds the old names to search', async () => {
  const id = await newItem('Humay');
  await rpc(OWNER, 'owner_merge', 'item', id, riceId);
  expect((await find('items', riceId)).aliases).toContain('Humay');
  expect(await newItem('humay')).toBe(riceId);
});

test('merging twice in a row leads to the last item, and never in a circle', async () => {
  const [a, b, c] = [await newItem('Chain a'), await newItem('Chain b'), await newItem('Chain c')];
  await rpc(OWNER, 'owner_merge', 'item', a, b);
  await expect(rpc(OWNER, 'owner_merge', 'item', b, a)).rejects.toThrow('cannot merge');
  await expect(rpc(OWNER, 'owner_merge', 'item', b, b)).rejects.toThrow('cannot merge');
  await rpc(OWNER, 'owner_merge', 'item', b, c);
  expect((await find('items', a)).mergedInto).toBe(c);
  expect((await find('items', c)).aliases.sort()).toEqual(['Chain a', 'Chain b']);
  await rpc(A, 'save_list', receiptFor(a));
  expect((await catalog()).prices[0].itemId).toBe(c);
});

test('kinds of a merged item move across, and same-named kinds merge', async () => {
  const [from, into] = [await newItem('Kinds from'), await newItem('Kinds into')];
  const [red, oldRed, big] = [await newKind(into, 'Red'), await newKind(from, ' RED '), await newKind(from, 'Big')];
  await rpc(A, 'save_list', receiptFor(from, oldRed));
  await rpc(OWNER, 'owner_merge', 'item', from, into);
  expect((await catalog()).prices).toMatchObject([{ itemId: into, kindId: red }]);
  expect(await find('kinds', oldRed)).toMatchObject({ itemId: into, mergedInto: red });
  expect(await find('kinds', big)).toMatchObject({ itemId: into, mergedInto: null });
  await db.exec('delete from lists');
  await rpc(A, 'save_list', receiptFor(from, oldRed));
  expect((await catalog()).prices).toMatchObject([{ itemId: into, kindId: red }]);
});

test('kinds and places merge too, but not kinds of different items', async () => {
  const id = await newItem('Mergeable');
  const [k1, k2] = [await newKind(id, 'One'), await newKind(id, 'Uno')];
  const other = await rpc(A, 'add_place', stall({ label: 'Stall nine' }));
  const r = receiptFor(id, k2);
  r.lines[0].placeId = other;
  await rpc(A, 'save_list', r);
  await rpc(OWNER, 'owner_merge', 'kind', k2, k1);
  await rpc(OWNER, 'owner_merge', 'place', other, placeId);
  expect((await catalog()).prices).toMatchObject([{ kindId: k1, placeId }]);
  const far = await newKind(riceId, 'Far kind');
  await expect(rpc(OWNER, 'owner_merge', 'kind', k1, far)).rejects.toThrow('cannot merge');
});

test('restoring a reported price shows it again, for good', async () => {
  const r = receiptFor(riceId), id = r.lines[0].id;
  await rpc(A, 'save_list', r);
  await rpc(B, 'report_price', id);
  await rpc(C, 'report_price', id);
  expect((await catalog()).prices).toEqual([]);
  expect((await rpc(OWNER, 'owner_queue')).prices).toMatchObject([{ lineId: id, paid: 5000, reports: 2 }]);
  await rpc(OWNER, 'owner_set_hidden', 'price', id, false);
  await rpc(D, 'report_price', id);
  expect((await catalog()).prices).toHaveLength(1);
  expect((await rpc(OWNER, 'owner_queue')).prices).toEqual([]);
});

test('changing a restored price means it needs checking again', async () => {
  const r = receiptFor(riceId), id = r.lines[0].id;
  await rpc(A, 'save_list', r);
  await rpc(B, 'report_price', id);
  await rpc(C, 'report_price', id);
  await rpc(OWNER, 'owner_set_hidden', 'price', id, false);
  await rpc(A, 'save_list', r);
  expect((await catalog()).prices).toHaveLength(1);
  await rpc(A, 'save_list', { ...r, lines: [{ ...r.lines[0], paid: 1 }] });
  expect((await catalog()).prices).toEqual([]);
});

test('a hidden price stays hidden when its receipt is sent again', async () => {
  const r = receiptFor(riceId);
  await rpc(A, 'save_list', r);
  await rpc(OWNER, 'owner_set_hidden', 'price', r.lines[0].id, true);
  await rpc(A, 'save_list', r);
  expect((await catalog()).prices).toEqual([]);
});

test('the owner never sees a reported price once its receipt is private', async () => {
  const r = receiptFor(riceId);
  await rpc(A, 'save_list', r);
  await rpc(B, 'report_price', r.lines[0].id);
  await rpc(A, 'save_list', { ...r, shared: false });
  expect((await rpc(OWNER, 'owner_queue')).prices).toEqual([]);
});

test('new names wait in the queue until renamed, hidden or kept', async () => {
  const [a, b, c] = [await newItem('Queue a'), await newItem('Queue b'), await newItem('Queue c')];
  const queued = async () => (await rpc(OWNER, 'owner_queue')).items.map((i: any) => i.id).filter((i: string) => [a, b, c].includes(i));
  expect((await queued()).sort()).toEqual([a, b, c].sort());
  await rpc(OWNER, 'owner_rename', 'item', a, { en: 'Queue one', fil: ' ', ceb: 'Usa' });
  await rpc(OWNER, 'owner_set_hidden', 'item', b, true);
  await rpc(OWNER, 'owner_set_hidden', 'item', c, false);
  expect(await queued()).toEqual([]);
  expect((await find('items', a)).names).toEqual({ en: 'Queue one', ceb: 'Usa' });
  expect((await find('items', b)).hidden).toBe(true);
  await rpc(OWNER, 'owner_rename', 'place', placeId, { en: 'Stall 9A' });
  expect((await find('places', placeId)).label).toBe('Stall 9A');
  await expect(rpc(OWNER, 'owner_rename', 'price', a, { en: 'X' })).rejects.toThrow('unknown type');
  await expect(rpc(OWNER, 'owner_rename', 'item', a, { en: ' ' })).rejects.toThrow('violates');
  await expect(rpc(OWNER, 'owner_set_hidden', 'item', crypto.randomUUID(), true)).rejects.toThrow('not found');
});

test('a translation brings a checked item or kind back to the queue, unless it adds nothing', async () => {
  const id = await newItem('Pomelo'), k = await newKind(id, 'Pink');
  const queued = async () => {
    const q = await rpc(OWNER, 'owner_queue');
    return [...q.items, ...q.kinds].map((x: any) => x.id).filter((x: string) => [id, k].includes(x));
  };
  await rpc(OWNER, 'owner_set_hidden', 'item', id, false);
  await rpc(OWNER, 'owner_set_hidden', 'kind', k, false);
  await rpc(B, 'add_names', 'item', id, { en: 'Other' });
  expect(await queued()).toEqual([]);
  await rpc(B, 'add_names', 'item', id, { fil: 'Suha' });
  await rpc(B, 'add_names', 'kind', k, { fil: 'Rosas' });
  expect(await queued()).toEqual([id, k]);
});

test('a translation follows a merge, and leaves a hidden item alone', async () => {
  const [from, into, hidden] = [await newItem('Sinkamas'), await newItem('Jicama'), await newItem('Hidden thing')];
  await rpc(OWNER, 'owner_merge', 'item', from, into);
  await rpc(B, 'add_names', 'item', from, { ceb: 'Singkamas' });
  expect((await find('items', into)).names).toEqual({ en: 'Jicama', ceb: 'Singkamas' });
  expect((await find('items', from)).names).toEqual({ en: 'Sinkamas' });
  await rpc(OWNER, 'owner_set_hidden', 'item', hidden, true);
  await rpc(B, 'add_names', 'item', hidden, { fil: 'Tago' });
  expect((await find('items', hidden)).names).toEqual({ en: 'Hidden thing' });
});

test('prices of a hidden item, kind or place are not shown', async () => {
  const id = await newItem('Hideable'), k = await newKind(id, 'Hideable kind');
  await rpc(A, 'save_list', receiptFor(id, k));
  for (const [type, target] of [['item', id], ['kind', k], ['place', placeId]]) {
    await rpc(OWNER, 'owner_set_hidden', type, target, true);
    expect((await catalog()).prices).toEqual([]);
    await rpc(OWNER, 'owner_set_hidden', type, target, false);
    expect((await catalog()).prices).toHaveLength(1);
  }
});
