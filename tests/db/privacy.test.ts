import type { ShoppingList } from '../../src/types';
import { line, list, stall } from '../make';
import { callableBy, db, idOf, rpc, user } from './harness';

const A = await user(), B = await user();
const itemId = await idOf('items', 'Pork');
const placeId = await rpc(A, 'add_place', stall());
const priced = () => line({ itemId, placeId, bought: 1.2, paid: 43800, ticked: true });
const blank = () => line({ itemId, placeId, bought: 1, ticked: true });

let receipt: ShoppingList;
beforeEach(async () => {
  await db.exec('delete from lists');
  receipt = list({ finished: true, lines: [priced(), blank()] });
});

test('no role can touch any table or view directly', async () => {
  const { rows } = await db.query(`select c.relname, r from pg_class c, unnest(array['anon','authenticated']) r
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v')
      and has_table_privilege(r, c.oid, 'select,insert,update,delete,truncate,references,trigger')`);
  expect(rows).toEqual([]);
});

test('every table has row security on and no policies', async () => {
  const { rows } = await db.query(`select relname from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
  expect(rows).toEqual([]);
  expect((await db.query('select 1 from pg_policies')).rows).toEqual([]);
});

test('every function runs as its owner with an empty search path', async () => {
  const { rows } = await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace
    and not (prosecdef and coalesce('search_path=""' = any(proconfig), false))`);
  expect(rows).toEqual([]);
});

test('visitors can call only catalog and the photos in it', async () => {
  expect(await callableBy('anon')).toEqual(['catalog', 'store_photo']);
  await expect(rpc(null, 'my_lists')).rejects.toThrow(/permission denied/);
});

test('signed-in people can call only the agreed functions', async () => {
  expect(await callableBy('authenticated')).toEqual(['add_item', 'add_kind', 'add_names', 'add_place', 'catalog', 'confirm_store_prices',
    'delete_account', 'delete_list', 'is_owner', 'my_lists', 'my_points', 'my_store', 'open_store', 'owner_merge', 'owner_queue', 'owner_rename',
    'owner_set_hidden', 'owner_set_photo', 'owner_set_store', 'remove_store_photo', 'remove_store_price', 'report_price', 'save_list',
    'save_store_photo', 'save_store_price', 'store_photo']);
});

test("B cannot read, overwrite or delete A's receipt", async () => {
  await rpc(A, 'save_list', receipt);
  expect(await rpc(B, 'my_lists')).toEqual([]);
  await expect(rpc(B, 'save_list', { ...receipt, updatedAt: '2026-12-25T01:00:00.000Z', lines: [] })).rejects.toThrow('not your list');
  await rpc(B, 'delete_list', receipt.id);
  const [mine] = await rpc(A, 'my_lists');
  expect(mine.lines).toHaveLength(2);
});

test("B cannot take over A's line using its public id", async () => {
  await rpc(A, 'save_list', receipt);
  const { lineId } = (await rpc(null, 'catalog')).prices[0];
  await expect(rpc(B, 'save_list', list({ finished: true, lines: [{ ...priced(), id: lineId, paid: 1 }] }))).rejects.toThrow('another list');
  expect(await rpc(B, 'my_lists')).toEqual([]);
  expect((await rpc(null, 'catalog')).prices[0]).toMatchObject({ lineId, paid: 43800 });
});

test('my_lists gives only the lists asked for, and never someone else’s', async () => {
  const [mine, other, theirs] = [list(), list(), list()];
  await rpc(A, 'save_list', mine);
  await rpc(A, 'save_list', other);
  await rpc(B, 'save_list', theirs);
  expect((await rpc(A, 'my_lists', [mine.id, theirs.id])).map((l: any) => l.id)).toEqual([mine.id]);
  expect(await rpc(A, 'my_lists', [])).toEqual([]);
});

test('my_lists gives back exactly what was saved', async () => {
  await rpc(A, 'save_list', receipt);
  expect(await rpc(A, 'my_lists')).toEqual([receipt]);
});

test('shared prices carry only the agreed fields', async () => {
  await rpc(A, 'save_list', receipt);
  const [p] = (await rpc(null, 'catalog')).prices;
  expect(Object.keys(p).sort()).toEqual(['amount', 'byStore', 'date', 'itemId', 'kindId', 'lineId', 'paid', 'placeId', 'unit']);
  const all = JSON.stringify(await rpc(null, 'catalog'));
  expect(all).not.toContain(A);
  expect(all).not.toContain(receipt.id);
});

test('deleting an account that is not there undoes everything', async () => {
  await db.exec('alter table lists drop constraint lists_owner_fkey');
  const gone = crypto.randomUUID();
  await rpc(gone, 'save_list', { ...receipt, shared: false });
  await expect(rpc(gone, 'delete_account')).rejects.toThrow('account not found');
  expect(await rpc(gone, 'my_lists')).toHaveLength(1);
  await db.exec('delete from lists; alter table lists add constraint lists_owner_fkey foreign key (owner) references auth.users on delete set null');
});

test('deleting an account keeps shared prices and nothing else', async () => {
  await rpc(A, 'save_list', receipt);
  await rpc(A, 'save_list', list({ finished: true, shared: false, lines: [priced()] }));
  await rpc(A, 'save_list', list({ lines: [priced()] }));
  await rpc(A, 'save_list', list({ finished: true, lines: [blank()] }));
  await rpc(B, 'save_list', list({ lines: [blank()] }));
  await rpc(A, 'delete_account');
  expect((await db.query('select owner from lists where owner is distinct from $1', [B])).rows).toEqual([{ owner: null }]);
  expect((await db.query('select 1 from lines l join lists s on s.id = l.list_id where s.owner is null')).rows).toHaveLength(1);
  expect((await db.query('select 1 from auth.users where id = $1', [A])).rows).toEqual([]);
  expect((await db.query('select added_by from places where id = $1', [placeId])).rows).toEqual([{ added_by: null }]);
  expect(await rpc(B, 'my_lists')).toHaveLength(1);
  expect((await rpc(null, 'catalog')).prices).toHaveLength(1);
});
