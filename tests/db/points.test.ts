import { today } from '../../src/core/dates';
import type { Line } from '../../src/types';
import { addDays, line, list, stall } from '../make';
import { db, idOf, rpc, user } from './harness';

const OWNER = await user(), A = await user(), B = await user(), C = await user();
await db.query('insert into app_owner values ($1)', [OWNER]);
const pork = await idOf('items', 'Pork'), rice = await idOf('items', 'Rice'), chicken = await idOf('items', 'Chicken');
const placeId = await rpc(A, 'add_place', stall());
const DAY = today();

const bought = (o: Partial<Line> = {}) => line({ itemId: pork, placeId, bought: 1, paid: 36500, ticked: true, ...o });
const receipt = (lines: Line[], o: object = {}) => list({ finished: true, date: DAY, lines, ...o });
const points = (who: string) => rpc(who, 'my_points');

beforeEach(async () => { await db.exec('delete from lists'); });

test('each shared price earns a point, and private, blank or unplaced ones earn none', async () => {
  expect(await points(A)).toEqual({ total: 0, month: 0, place: 1, of: 0 });
  await rpc(A, 'save_list', receipt([bought(), bought({ itemId: rice }), bought({ itemId: chicken, paid: null }), bought({ itemId: chicken, placeId: null })]));
  await rpc(A, 'save_list', receipt([bought({ itemId: chicken })], { shared: false }));
  expect(await points(A)).toEqual({ total: 2, month: 2, place: 1, of: 1 });
});

test('the same thing at the same place on the same day counts once', async () => {
  await rpc(A, 'save_list', receipt([bought(), bought({ paid: 36000 })]));
  await rpc(A, 'save_list', receipt([bought({ bought: 500, unit: 'g' })]));
  expect((await points(A)).total).toBe(1);
  await rpc(A, 'save_list', receipt([bought()], { date: addDays(DAY, -1) }));
  expect((await points(A)).total).toBe(2);
});

test('a price others can no longer see stops counting', async () => {
  const lines = [bought(), bought({ itemId: rice }), bought({ itemId: chicken })];
  await rpc(A, 'save_list', receipt(lines));
  await rpc(B, 'report_price', lines[0].id);
  expect((await points(A)).total).toBe(3); // one person is not enough
  await rpc(C, 'report_price', lines[0].id);
  await rpc(OWNER, 'owner_set_hidden', 'price', lines[1].id, true);
  expect((await points(A)).total).toBe(1);
});

test('the place this month counts only this month, and ties share a place', async () => {
  await rpc(A, 'save_list', receipt([bought(), bought({ itemId: rice })]));
  await rpc(B, 'save_list', receipt([bought()]));
  await rpc(C, 'save_list', receipt([bought()]));
  expect(await points(A)).toMatchObject({ place: 1, of: 3 });
  expect(await points(B)).toMatchObject({ month: 1, place: 2, of: 3 });
  expect(await points(C)).toMatchObject({ month: 1, place: 2, of: 3 });
  await db.query('update lines set shared_on = $1 where list_id in (select id from lists where owner = $2)', [addDays(DAY, -40), A]);
  expect(await points(A)).toEqual({ total: 2, month: 0, place: 3, of: 2 });
  expect(await points(B)).toMatchObject({ place: 1, of: 2 });
});

test('a store earns nothing for its own prices, and a deleted account is not counted', async () => {
  await rpc(A, 'open_store', placeId);
  await rpc(OWNER, 'owner_set_store', (await rpc(A, 'my_store')).id, true);
  await rpc(A, 'save_store_price', { lineId: null, itemId: pork, kindId: null, amount: 1, unit: 'kg', paid: 36500 });
  expect(await points(A)).toEqual({ total: 0, month: 0, place: 1, of: 0 });
  const gone = await user();
  await rpc(gone, 'save_list', receipt([bought()]));
  await rpc(gone, 'delete_account');
  expect((await points(A)).of).toBe(0);
});

test('visitors have no points', async () => {
  await expect(rpc(null, 'my_points')).rejects.toThrow(/permission denied/);
});
