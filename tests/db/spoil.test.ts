// One person must not be able to spoil a price for everyone.
import { today } from '../../src/core/dates';
import type { Line } from '../../src/types';
import { addDays, kind, line, list, stall } from '../make';
import { db, idOf, rpc, user } from './harness';

const DAY = today();
const people = await Promise.all(Array.from({ length: 6 }, user));
const [A, B, C, BAD, BAD2, OWNER] = people;
await db.query('insert into app_owner values ($1)', [OWNER]);
const pork = await idOf('items', 'Pork');
const belly = await rpc(A, 'add_kind', kind({ itemId: pork, names: { en: 'Test cut' } }));
const [s1, s2, s3] = await Promise.all(['Spoil 1', 'Spoil 2', 'Spoil 3'].map(label => rpc(A, 'add_place', stall({ label }))));

/** Shares one price, in pesos for a kilo unless told otherwise, and gives back its id. */
async function pays(who: string, placeId: string, pesos: number, o: Partial<Line> = {}, date = DAY): Promise<string> {
  const l = line({ itemId: pork, kindId: belly, placeId, bought: 1, paid: pesos * 100, ticked: true, ...o });
  await rpc(who, 'save_list', list({ finished: true, date, lines: [l] }));
  return l.id;
}
const shown = async (): Promise<Record<string, number>> =>
  Object.fromEntries((await rpc(null, 'catalog')).prices.map((p: any) => [p.placeId, p.paid / 100]));
const toCheck = async () => (await rpc(OWNER, 'owner_queue')).prices.map((p: any) => [p.lineId, p.reports]);
const honest = async () => [await pays(A, s1, 380), await pays(B, s2, 370), await pays(C, s3, 390)];

beforeEach(async () => { await db.exec('delete from lists'); });

test.each([38, 3800])('₱%i, where ₱380 is usual, waits for the owner and the price before it stays', async pesos => {
  await honest();
  const id = await pays(BAD, s1, pesos);
  expect(await shown()).toEqual({ [s1]: 380, [s2]: 370, [s3]: 390 });
  expect(await toCheck()).toEqual([[id, 0]]);
  expect(await rpc(BAD, 'my_points')).toMatchObject({ total: 0 });
  await rpc(OWNER, 'owner_set_hidden', 'price', id, false); // the owner says it is right
  expect((await shown())[s1]).toBe(pesos);
  expect(await toCheck()).toEqual([]);
});

test('prices up to half and double are shown, also in grams', async () => {
  await honest();
  await pays(BAD, s1, 95, { bought: 500, unit: 'g' }); // ₱190 per kilo
  await pays(BAD2, s2, 760);
  expect(await shown()).toEqual({ [s1]: 95, [s2]: 760, [s3]: 390 });
});

test('one person’s many prices count once, so they cannot move the usual price', async () => {
  await honest();
  for (const place of [s1, s2, s3, s1, s2, s3]) await pays(BAD, place, 38);
  expect(await shown()).toEqual({ [s1]: 380, [s2]: 370, [s3]: 390 });
});

test('with fewer than four people nothing is held, because nobody can say what is usual', async () => {
  await pays(A, s1, 380);
  await pays(B, s2, 380);
  await pays(BAD, s1, 38);
  expect((await shown())[s1]).toBe(38);
});

test('two people with false prices cannot make the honest ones look odd', async () => {
  await pays(A, s1, 380);
  await pays(BAD, s2, 3800);
  await pays(BAD2, s3, 3900);
  expect((await shown())[s1]).toBe(380);
  await pays(B, s1, 370);
  expect((await shown())[s1]).toBe(370);
  await pays(C, s1, 390);
  expect(await shown()).toEqual({ [s1]: 390 }); // and three honest ones hold the false ones back
});

test('it is shown once someone else pays about the same there', async () => {
  await honest();
  await pays(BAD, s1, 900);
  await pays(BAD, s1, 900); // the same person again is no proof
  expect((await shown())[s1]).toBe(380);
  await pays(B, s1, 880);
  expect((await shown())[s1]).toBe(880);
});

test('a real change of price shows as soon as half the people pay it, and old prices keep their point', async () => {
  for (const [who, place] of [[A, s1], [B, s2], [C, s3], [OWNER, s3]]) await pays(who, place, 380, {}, addDays(DAY, -3));
  await pays(A, s1, 900);
  expect((await shown())[s1]).toBe(380);
  await pays(B, s2, 910);
  expect(await shown()).toEqual({ [s1]: 900, [s2]: 910, [s3]: 380 });
  await db.query('update lists set bought_on = bought_on - 30 where bought_on < $1', [DAY]);
  await pays(C, s3, 920);
  await pays(OWNER, s3, 930);
  expect(await shown()).toMatchObject({ [s1]: 900, [s2]: 910 });
  expect(await rpc(A, 'my_points')).toMatchObject({ total: 2 });
});

test('two people cannot hide a price that is about the usual one, but the owner hears of it', async () => {
  const [id] = await honest();
  await rpc(BAD, 'report_price', id);
  await rpc(BAD2, 'report_price', id);
  expect((await shown())[s1]).toBe(380);
  expect(await toCheck()).toEqual([[id, 2]]);
});

test('two people still hide one that is somewhat off', async () => {
  await honest();
  const id = await pays(BAD, s1, 600);
  await rpc(A, 'report_price', id);
  expect((await shown())[s1]).toBe(600);
  await rpc(B, 'report_price', id);
  expect((await shown())[s1]).toBe(380);
});

test('another kind, or no kind, is not measured against this one', async () => {
  await honest();
  await pays(BAD, s1, 100, { kindId: null });
  expect((await rpc(null, 'catalog')).prices).toHaveLength(4);
});

test('a store the owner approved may be far from the usual price', async () => {
  await honest();
  await rpc(BAD, 'open_store', s1);
  const store = await rpc(BAD, 'my_store');
  await rpc(BAD, 'save_store_price', { lineId: null, itemId: pork, kindId: belly, amount: 1, unit: 'kg', paid: 15000 });
  await rpc(OWNER, 'owner_set_store', store.id, true, null);
  await db.exec(`update lists set bought_on = bought_on - 1 where store_place is null`); // or what a shopper paid today comes first
  expect((await shown())[s1]).toBe(150);
  expect(await toCheck()).toEqual([]);
});

test('an amount near nothing does not stop the prices from loading', async () => {
  await honest();
  await pays(BAD, s1, 380, { bought: 1e-320 });
  expect(await shown()).toEqual({ [s1]: 380, [s2]: 370, [s3]: 390 });
});
