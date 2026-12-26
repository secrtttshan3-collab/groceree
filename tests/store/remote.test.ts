// @vitest-environment jsdom
import migration from '../../supabase/migrations/001_init.sql?raw';
import { Offline, supabaseRemote } from '../../src/store/remote';
import { item, jpeg, kind, list, stall } from '../make';

afterEach(() => vi.unstubAllGlobals());

const remote = () => supabaseRemote('http://db.test', 'anon-key');

test('every call matches a function and its argument names in the migration', async () => {
  const calls: [string, string[]][] = [];
  vi.stubGlobal('fetch', async (url: string | URL, o: RequestInit) => {
    calls.push([String(url).split('/rpc/')[1], Object.keys(JSON.parse(String(o.body ?? '{}')))]);
    return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const r = remote();
  await r.catalog(); await r.myLists(); await r.saveList(list()); await r.deleteList('x');
  await r.addItem(item(), 'en'); await r.addKind(kind()); await r.addPlace(stall()); await r.addNames('item', 'x', { fil: 'A' }); await r.reportPrice('x');
  await r.isOwner(); await r.ownerQueue(); await r.ownerRename('item', 'x', { en: 'A' }); await r.ownerMerge('item', 'x', 'y');
  await r.ownerSetHidden('price', 'x', true); await r.deleteAccount();
  await r.ownerSetStore('x', true); await r.ownerSetPhoto('x', true); await r.myStore(); await r.openStore('x');
  await r.saveStorePrice({ lineId: null, itemId: 'x', kindId: null, amount: 1, unit: 'kg', paid: 100 }); await r.removeStorePrice('x'); await r.confirmStorePrices();
  await r.storePhoto('x'); await r.saveStorePhoto(jpeg()); await r.removeStorePhoto();
  expect(calls).toHaveLength(25);
  for (const [name, args] of calls) {
    const declared = new RegExp(`create function ${name}\\(([^)]*)\\)`).exec(migration)![1];
    expect([name, args.sort()]).toEqual([name, declared.split(',').map(a => a.trim().split(' ')[0]).filter(Boolean).sort()]);
  }
});

test('no signal is told apart from a refusal', async () => {
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  await expect(remote().saveList(list())).rejects.toBeInstanceOf(Offline);
  await expect(remote().requestCode('a@example.com')).rejects.toBeInstanceOf(Offline);
  vi.stubGlobal('fetch', async () => new Response('{"message":"not your list","code":"42501"}', { status: 403 }));
  const refused = await remote().saveList(list()).catch(e => e);
  expect(refused).not.toBeInstanceOf(Offline);
  expect(refused.message).toBe('not your list');
});

test('a visitor has no user id, even with no signal', async () => {
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  expect(await remote().userId()).toBeNull();
});
