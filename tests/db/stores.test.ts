import { today } from '../../src/core/dates';
import { addDays, item, line, list, stall } from '../make';
import { db, idOf, rpc, user } from './harness';

const OWNER = await user(), SELLER = await user(), A = await user(), B = await user();
await db.query('insert into app_owner values ($1)', [OWNER]);
const pork = await idOf('items', 'Pork'), rice = await idOf('items', 'Rice'), belly = await idOf('kinds', 'Belly');
const placeId = await rpc(A, 'add_place', stall());
const DAY = today();

const offer = (o: object = {}) => ({ lineId: null, itemId: pork, kindId: null, amount: 1, unit: 'kg', paid: 36500, ...o });
const post = (o: object = {}, who = SELLER) => rpc(who, 'save_store_price', offer(o));
const mine = (who = SELLER) => rpc(who, 'my_store');
const prices = async () => (await rpc(null, 'catalog')).prices;
const receipt = (o: object = {}, date = DAY) =>
  list({ finished: true, date, lines: [line({ itemId: pork, placeId, bought: 1, paid: 38000, ticked: true, ...o })] });
async function open(who = SELLER, approve = true, at = placeId) {
  await rpc(who, 'open_store', at);
  const { id } = await mine(who);
  if (approve) await rpc(OWNER, 'owner_set_store', id, true);
  return id;
}

beforeEach(async () => { await db.exec('delete from lists'); });

test('a store waits for the owner, and only then are its prices public', async () => {
  expect(await mine()).toBeNull();
  const id = await open(SELLER, false);
  await post();
  expect(await prices()).toEqual([]);
  expect((await rpc(OWNER, 'owner_queue')).stores).toEqual([{ id, placeId, approved: false, photo: null, waitingPhoto: null }]);
  await rpc(OWNER, 'owner_set_store', id, true);
  const [p] = await prices();
  expect(p).toMatchObject({ itemId: pork, kindId: null, placeId, amount: 1, unit: 'kg', paid: 36500, date: DAY, byStore: true });
  expect(await mine()).toEqual({ id, placeId, approved: true, photo: null, waitingPhoto: null, prices: [p] });
  expect((await rpc(OWNER, 'owner_queue')).stores).toEqual([{ id, placeId, approved: true, photo: null, waitingPhoto: null }]);
});

test('others cannot approve a store, read it or change its prices', async () => {
  const id = await open();
  await post();
  const [{ lineId }] = await prices();
  await expect(rpc(A, 'owner_set_store', id, false)).rejects.toThrow('owner only');
  expect(await mine(A)).toBeNull();
  await expect(post({}, A)).rejects.toThrow('no store');
  await rpc(A, 'remove_store_price', lineId);
  await rpc(A, 'delete_list', id);
  expect(await prices()).toHaveLength(1);
});

test('one store for each account, and one approved store for each place', async () => {
  const id = await open(SELLER, false);
  await rpc(SELLER, 'open_store', placeId); // sent again after a lost reply
  expect((await mine()).id).toBe(id);
  const rival = await open(A, false);
  await rpc(OWNER, 'owner_set_store', id, true);
  await expect(rpc(OWNER, 'owner_set_store', rival, true)).rejects.toThrow('already has a store');
  await expect(rpc(B, 'open_store', placeId)).rejects.toThrow('already has a store');
  await expect(rpc(B, 'open_store', crypto.randomUUID())).rejects.toThrow('unknown place');
});

test('a new price replaces the old one of the same thing, but not of another kind or type of unit', async () => {
  await open();
  await post();
  await post({ kindId: belly, paid: 40000 });
  await post({ unit: 'piece', paid: 9000 });
  await post({ amount: 500, unit: 'g', paid: 18000 });
  expect((await mine()).prices.map((p: any) => p.paid).sort()).toEqual([18000, 40000, 9000]);
});

test('changing a price replaces it even when its kind or unit changes too', async () => {
  await open();
  await post();
  const [{ lineId }] = (await mine()).prices;
  await post({ lineId, kindId: belly, unit: 'piece', paid: 9000 });
  expect((await mine()).prices).toMatchObject([{ kindId: belly, unit: 'piece', paid: 9000 }]);
});

test('a price can be removed, and unclear ones are refused', async () => {
  await open();
  await post();
  await rpc(SELLER, 'remove_store_price', (await mine()).prices[0].lineId);
  expect((await mine()).prices).toEqual([]);
  await expect(post({ paid: null })).rejects.toThrow('violates');
  await expect(post({ amount: null })).rejects.toThrow('violates');
  await expect(post({ itemId: crypto.randomUUID() })).rejects.toThrow('violates');
  await expect(post({ itemId: rice, kindId: belly })).rejects.toThrow('another item');
});

test('confirming makes every price new again', async () => {
  await open();
  await post();
  await post({ itemId: rice });
  await db.query('update lines set posted_on = $1', [addDays(DAY, -9)]);
  expect((await prices()).map((p: any) => p.date)).toEqual([addDays(DAY, -9), addDays(DAY, -9)]);
  await rpc(A, 'confirm_store_prices');
  expect((await prices())[0].date).toBe(addDays(DAY, -9));
  await rpc(SELLER, 'confirm_store_prices');
  expect((await prices()).map((p: any) => p.date)).toEqual([DAY, DAY]);
});

test('the newest price is used, and on the same day what a shopper paid', async () => {
  await open();
  await post();
  await rpc(A, 'save_list', receipt({}, addDays(DAY, -1)));
  expect(await prices()).toMatchObject([{ paid: 36500, byStore: true }]);
  await rpc(A, 'save_list', receipt());
  expect(await prices()).toMatchObject([{ paid: 38000, byStore: false }]);
});

test('two reports hide a store price, sending it again does not bring it back, but a new price does', async () => {
  await open();
  await post();
  const [{ lineId }] = await prices();
  await rpc(A, 'report_price', lineId);
  await rpc(B, 'report_price', lineId);
  await post();
  expect(await prices()).toEqual([]);
  expect((await rpc(OWNER, 'owner_queue')).prices).toMatchObject([{ lineId, date: DAY, byStore: true, reports: 2 }]);
  await post({ paid: 37000 });
  expect(await prices()).toMatchObject([{ paid: 37000 }]);
});

test('a store is never mixed up with the receipts of its account', async () => {
  const id = await open();
  await post();
  expect(await rpc(SELLER, 'my_lists')).toEqual([]);
  await expect(rpc(SELLER, 'save_list', list({ id, lines: [] }))).rejects.toThrow('not your list');
  await fill(id, 100);
  expect(await rpc(SELLER, 'save_list', receipt())).toEqual({ held: 0 }); // the shopper's daily limit is separate
});

test('a store holds up to 300 prices', async () => {
  await fill(await open(), 300);
  await expect(post()).rejects.toThrow('too many prices');
});

const fill = (id: string, n: number) => db.query(`insert into lines
  (id, list_id, position, item_id, place_id, wanted, amount, unit, paid_centavos, ticked, shared_on, posted_on)
  select gen_random_uuid(), $1, 0, $2, $3, 1, 1, 'kg', 100, true, $4, $4 from generate_series(1, $5::int)`, [id, rice, placeId, DAY, n]);

test('merging places and items moves a store and its prices', async () => {
  const wrong = await rpc(A, 'add_place', stall({ label: 'Stal 9' }));
  const baboy = await rpc(A, 'add_item', item({ names: { fil: 'Karneng baboy' } }), 'fil');
  await open(SELLER, true, wrong);
  await rpc(OWNER, 'owner_merge', 'place', wrong, placeId);
  await rpc(OWNER, 'owner_merge', 'item', baboy, pork);
  await post({ itemId: baboy });
  expect(await prices()).toMatchObject([{ placeId, itemId: pork }]);
  expect((await mine()).placeId).toBe(placeId);
  await expect(rpc(B, 'open_store', wrong)).rejects.toThrow('already has a store');
});

test('a store and its prices go when the owner, the store or a deleted account removes them', async () => {
  const id = await open();
  await post();
  await rpc(OWNER, 'owner_set_store', id, false);
  expect(await mine()).toBeNull();
  await expect(rpc(OWNER, 'owner_set_store', id, true)).rejects.toThrow('not found');

  await rpc(SELLER, 'delete_list', await open());
  expect(await mine()).toBeNull();

  const gone = await user();
  await open(gone);
  await post({}, gone);
  await rpc(gone, 'save_list', receipt({ itemId: rice }));
  await rpc(gone, 'delete_account');
  expect(await prices()).toMatchObject([{ itemId: rice, byStore: false }]);
  expect((await db.query('select 1 from lists')).rows).toHaveLength(1);
});

test('the owner cannot remove a receipt as if it were a store', async () => {
  const r = receipt();
  await rpc(A, 'save_list', r);
  await expect(rpc(OWNER, 'owner_set_store', r.id, false)).rejects.toThrow('not found');
  expect(await rpc(A, 'my_lists')).toHaveLength(1);
});
