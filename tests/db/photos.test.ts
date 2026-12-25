import { today } from '../../src/core/dates';
import { jpeg, stall } from '../make';
import { db, rpc, user } from './harness';

const OWNER = await user(), SELLER = await user(), RIVAL = await user(), A = await user();
await db.query('insert into app_owner values ($1)', [OWNER]);
const placeId = await rpc(A, 'add_place', stall()), otherPlace = await rpc(A, 'add_place', stall({ label: 'Stall 10' }));

const mine = (who = SELLER) => rpc(who, 'my_store');
const publicPhotos = async () => (await rpc(null, 'catalog')).photos;
const add = async (fill = 'a', who = SELLER) => { await rpc(who, 'save_store_photo', jpeg(fill)); return (await mine(who)).waitingPhoto.id as string; };
async function open(who = SELLER, at = placeId) { await rpc(who, 'open_store', at); return (await mine(who)).id as string; }
const kept = async () => (await db.query<{ n: number }>('select count(*)::int as n from store_photos')).rows[0].n;

beforeEach(async () => { await db.exec('delete from lists'); });

test('a photo is public once the owner approves the store with it', async () => {
  const store = await open(), photo = await add();
  expect(await publicPhotos()).toEqual([]);
  expect((await rpc(OWNER, 'owner_queue')).stores).toMatchObject([{ id: store, photo: null, waitingPhoto: { id: photo, date: today() } }]);
  await rpc(OWNER, 'owner_set_store', store, true, photo);
  expect(await publicPhotos()).toEqual([{ id: photo, placeId, date: today() }]); // and nothing that gives the store's id away
  expect(await rpc(null, 'store_photo', photo)).toBe(jpeg('a'));
  expect(await mine()).toMatchObject({ approved: true, photo: { id: photo }, waitingPhoto: null });
});

test('approving a photo that has changed since is refused, and approves nothing', async () => {
  const store = await open(), seen = await add('a');
  await add('b');
  for (const photo of [seen, null]) await expect(rpc(OWNER, 'owner_set_store', store, true, photo)).rejects.toThrow('the photo changed');
  await expect(rpc(OWNER, 'owner_set_photo', seen, true)).rejects.toThrow('the photo changed');
  expect(await mine()).toMatchObject({ approved: false, photo: null });
});

test('a later photo waits, and the old one stays up until then', async () => {
  const store = await open(), first = await add('a');
  await rpc(OWNER, 'owner_set_store', store, true, first);
  const second = await add('b');
  expect(await publicPhotos()).toMatchObject([{ id: first }]);
  await rpc(OWNER, 'owner_set_photo', second, true);
  expect(await publicPhotos()).toMatchObject([{ id: second }]);
  expect(await rpc(null, 'store_photo', first)).toBeNull();
});

test('a waiting photo is only for its store and the owner', async () => {
  await open();
  await open(RIVAL, otherPlace);
  const photo = await add();
  for (const who of [null, A, RIVAL]) expect(await rpc(who, 'store_photo', photo)).toBeNull();
  for (const who of [SELLER, OWNER]) expect(await rpc(who, 'store_photo', photo)).toBe(jpeg('a'));
  await expect(rpc(A, 'save_store_photo', jpeg())).rejects.toThrow('no store');
  await expect(rpc(A, 'owner_set_photo', photo, true)).rejects.toThrow('owner only');
});

test('only a JPEG of up to 150 KB is taken', async () => {
  await open();
  await rpc(SELLER, 'save_store_photo', jpeg('a', 153_600));
  for (const bad of [jpeg('a', 153_601), btoa('\x89PNG and more'), '%%%']) await expect(rpc(SELLER, 'save_store_photo', bad)).rejects.toThrow();
  expect((await mine()).waitingPhoto).not.toBeNull(); // the good one is still there
});

test('the owner removes a public or a waiting photo, and the store stays', async () => {
  const store = await open(), first = await add('a');
  await rpc(OWNER, 'owner_set_store', store, true, first);
  const second = await add('b');
  await rpc(OWNER, 'owner_set_photo', second, false);
  expect(await mine()).toMatchObject({ approved: true, photo: { id: first }, waitingPhoto: null });
  await rpc(OWNER, 'owner_set_photo', first, false);
  expect(await mine()).toMatchObject({ approved: true, photo: null, waitingPhoto: null });
  await expect(rpc(OWNER, 'owner_set_photo', first, false)).rejects.toThrow('the photo changed');
});

test.each<[string, (who: string, store: string) => Promise<void>]>([
  ['the store removes them', async (who, store) => {
    await rpc(who, 'remove_store_photo');
    expect(await mine(who)).toMatchObject({ id: store, approved: true, photo: null, waitingPhoto: null });
  }],
  ['the store closes', (who, store) => rpc(who, 'delete_list', store)],
  ['the owner removes the store', (_, store) => rpc(OWNER, 'owner_set_store', store, false)],
  ['the account is deleted', who => rpc(who, 'delete_account')],
])('both photos go when %s', async (_, remove) => {
  const who = await user(), store = await open(who);
  await rpc(OWNER, 'owner_set_store', store, true, await add('a', who));
  await add('b', who);
  expect(await kept()).toBe(2);
  await remove(who, store);
  expect(await kept()).toBe(0);
});

// Last, because merging places is for good.
test('a hidden place shows no photo, and of two merged stores the last approved is shown', async () => {
  const rival = await open(RIVAL, otherPlace), last = await add('b', RIVAL);
  const store = await open(), first = await add('a');
  await rpc(OWNER, 'owner_set_store', store, true, first);
  await rpc(OWNER, 'owner_set_hidden', 'place', placeId, true);
  expect(await publicPhotos()).toEqual([]);
  expect(await rpc(null, 'store_photo', first)).toBeNull();
  await rpc(OWNER, 'owner_set_hidden', 'place', placeId, false);
  await rpc(OWNER, 'owner_set_store', rival, true, last);
  expect(await publicPhotos()).toHaveLength(2);
  await rpc(OWNER, 'owner_merge', 'place', otherPlace, placeId);
  expect(await publicPhotos()).toEqual([{ id: last, placeId, date: today() }]);
});
