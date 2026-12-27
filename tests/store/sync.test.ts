// @vitest-environment jsdom
import { today } from '../../src/core/dates';
import { finish } from '../../src/core/receipts';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { loadPhotos, saveOwnPhoto } from '../../src/store/photos';
import { answerShare, clearPhone, replaceAccount, signIn, signOut, startSync, sync } from '../../src/store/sync';
import { Offline } from '../../src/store/remote';
import type { Names, NewName, ShoppingList } from '../../src/types';
import { addDays, item, jpeg, kind, line, list, stall } from '../make';
import { memoryDisk } from '../photos';

const pork = item();
const meatStall = stall();
let fake: ReturnType<typeof fakeRemote>;

beforeEach(() => {
  fake = fakeRemote({ market: { name: 'Market', lat: 10.3, lng: 123.9, sections: ['Meat'] }, items: [pork], kinds: [], places: [meatStall], prices: [] });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); reset(); });

const bought = () => line({ itemId: pork.id, placeId: meatStall.id, bought: 1, paid: 36500, ticked: true });
const seedList = (o: Partial<ShoppingList> = {}) => {
  const l = list({ dirty: true, ...o });
  update(s => ({ ...s, lists: [...s.lists, l] }));
  return l;
};
const seedLocalReceipt = (o: Partial<ShoppingList> = {}) => seedList({ finished: true, lines: [bought()], ...o });
const edit = (id: string, o: Partial<ShoppingList>) =>
  update(s => ({ ...s, lists: s.lists.map(l => l.id === id ? { ...l, dirty: true, updatedAt: new Date().toISOString(), ...o } : l) }));
const signInA = () => signIn(fake, 'a@example.com', '123456');
const saved = async (id: string) => (await fake.myLists()).find(l => l.id === id);

test('visitors get prices; nothing of theirs is sent', async () => {
  const calls = [vi.spyOn(fake, 'saveList'), vi.spyOn(fake, 'addItem'), vi.spyOn(fake, 'addKind'), vi.spyOn(fake, 'addPlace')];
  seedLocalReceipt();
  update(s => ({ ...s, newItems: [item({ names: { en: 'Squash' } })], newKinds: [kind()], newPlaces: [stall({ label: 'New' })] }));
  expect(await sync(fake)).toBe('ok');
  calls.forEach(c => expect(c).not.toHaveBeenCalled());
  expect(getState()).toMatchObject({ catalog: { items: [pork] }, catalogAt: expect.any(String), newItems: [{}], newKinds: [{}], newPlaces: [{}] });
  expect(getState().lists).toHaveLength(1);
});

test('a dropped reply leads to one receipt, not two', async () => {
  await signInA();
  seedLocalReceipt();
  fake.failAfterSave(1);
  expect(await sync(fake)).toBe('offline');
  expect(getState().lists[0].dirty).toBe(true);
  expect(await sync(fake)).toBe('ok');
  expect(await fake.myLists()).toHaveLength(1);
  expect(getState().lists.every(l => !l.dirty)).toBe(true);
});

test('new names go first, and lines follow the id the server gives back', async () => {
  await signInA();
  const [newItem, newPlace] = [item({ names: { ceb: 'pork' } }), stall({ label: 'stall 9' })]; // both already known
  const newKind = kind({ itemId: newItem.id });
  update(s => ({ ...s, lang: 'en', newItems: [newItem], newKinds: [newKind], newPlaces: [newPlace] }));
  const receipt = seedLocalReceipt({ lines: [{ ...bought(), itemId: newItem.id, kindId: newKind.id, placeId: newPlace.id }] });
  const addItem = vi.spyOn(fake, 'addItem');
  expect(await sync(fake)).toBe('ok');
  expect(addItem).toHaveBeenCalledWith(newItem, 'ceb'); // the language it was typed in, not the one on screen
  const ids = { itemId: pork.id, kindId: newKind.id, placeId: meatStall.id };
  expect((await saved(receipt.id))!.lines[0]).toMatchObject(ids);
  expect(getState().lists[0].lines[0]).toMatchObject(ids);
  expect(getState()).toMatchObject({ newItems: [], newKinds: [], newPlaces: [] });
  expect((await fake.catalog()).kinds).toMatchObject([{ id: newKind.id, itemId: pork.id }]);
});

test('a new name stays readable when the signal drops before the catalogue arrives', async () => {
  await signInA();
  const squash = item({ names: { en: 'Squash' } });
  update(s => ({ ...s, newItems: [squash] }));
  const catalog = vi.spyOn(fake, 'catalog').mockRejectedValueOnce(new Error('down'));
  expect(await sync(fake)).toBe('failed');
  expect(getState().newItems).toEqual([squash]);
  catalog.mockRestore();
  expect(await sync(fake)).toBe('ok');
  expect(getState().newItems).toEqual([]);
  expect(getState().catalog!.items).toHaveLength(2);
});

test('one refused name does not hold back the receipts', async () => {
  await signInA();
  const far = stall();
  vi.spyOn(fake, 'addPlace').mockRejectedValue(new Error('too far from the market'));
  update(s => ({ ...s, newPlaces: [far] }));
  const receipt = seedLocalReceipt();
  expect(await sync(fake)).toBe('failed');
  expect(await saved(receipt.id)).toBeTruthy();
  expect(getState().newPlaces).toEqual([far]);
});

test('a refused list stays as it was; the rest is sent, fetched and merged around it', async () => {
  await signInA();
  await fake.saveList(list({ lines: [line({ itemId: pork.id, wanted: 2 })] }));
  const tooLong = seedList({ lines: [line({ itemId: pork.id, wanted: 9 })], updatedAt: '2026-12-25T01:00:00.000Z' });
  const receipt = seedLocalReceipt();
  const save = fake.saveList;
  const limited = vi.spyOn(fake, 'saveList').mockImplementation(async l => {
    if (l.id === tooLong.id) throw new Error('too many lines: 300 in one list');
    return save(l);
  });
  expect(await sync(fake)).toBe('failed');
  expect(await saved(receipt.id)).toBeTruthy();
  expect(await fake.myLists()).toHaveLength(2);
  expect(getState().lists).toHaveLength(3);
  expect(getState().lists[0]).toEqual(tooLong); // first, so it is still the list on screen
  expect(getState().catalogAt).not.toBeNull();
  limited.mockRestore();
  expect(await sync(fake)).toBe('ok');
  expect((await saved(tooLong.id))!.lines.map(x => x.wanted)).toEqual([9, 2]);
});

test('an edit made while sending is not lost', async () => {
  await signInA();
  const l = seedList({ lines: [line({ itemId: pork.id })] });
  const save = fake.saveList;
  vi.spyOn(fake, 'saveList').mockImplementationOnce(async x => {
    const reply = await save(x);
    edit(l.id, { lines: [] });
    return reply;
  });
  await sync(fake);
  expect(getState().lists).toMatchObject([{ id: l.id, dirty: true, lines: [] }]);
  await sync(fake);
  expect((await saved(l.id))!.lines).toEqual([]);
});

test('merged ids are followed on lists, receipts and new kinds', async () => {
  await signInA();
  const [old, oldPlace] = [item({ mergedInto: pork.id }), stall({ mergedInto: meatStall.id })];
  const lines = () => [{ ...bought(), itemId: old.id, placeId: oldPlace.id }];
  fake.expireSession(); // so only the catalogue can correct them
  seedList({ lines: lines() });
  seedLocalReceipt({ lines: lines() });
  update(s => ({ ...s, newKinds: [kind({ itemId: old.id })] }));
  const c = await fake.catalog();
  vi.spyOn(fake, 'catalog').mockResolvedValue({ ...c, items: [...c.items, old], places: [...c.places, oldPlace] });
  await sync(fake);
  getState().lists.forEach(l => expect(l.lines[0]).toMatchObject({ itemId: pork.id, placeId: meatStall.id }));
  expect(getState().newKinds[0].itemId).toBe(pork.id);
});

describe('translations', () => {
  const durian = item({ names: { en: 'Durian' } });
  const translate = (names: Names, id = durian.id, type: NewName['type'] = 'item') =>
    update(s => ({ ...s, newNames: [...s.newNames, { type, id, names }] }));
  const known = async (id: string) => (await fake.catalog()).items.find(i => i.id === id)!.names;
  beforeEach(async () => {
    await signInA();
    await fake.addItem(durian, 'en');
    await sync(fake);
  });

  test('of a visitor stay on the phone until signing in', async () => {
    fake.expireSession();
    clearPhone();
    translate({ fil: 'Duryan' });
    expect(await sync(fake)).toBe('ok');
    expect(getState().newNames).toHaveLength(1);
    expect(await known(durian.id)).toEqual({ en: 'Durian' });
    await signInA();
    expect(getState().newNames).toEqual([]);
    expect(await known(durian.id)).toEqual({ en: 'Durian', fil: 'Duryan' });
  });

  test('of a new item and kind go after them, under the id the server gives back', async () => {
    const [mine, variety] = [item({ names: { ceb: 'durian' } }), kind({ names: { en: 'Native' } })];
    update(s => ({ ...s, newItems: [mine], newKinds: [{ ...variety, itemId: mine.id }] }));
    translate({ fil: 'Duryan' }, mine.id);
    translate({ ceb: 'Lumad' }, variety.id, 'kind');
    expect(await sync(fake)).toBe('ok');
    expect(getState()).toMatchObject({ newItems: [], newKinds: [], newNames: [] });
    expect(await known(durian.id)).toEqual({ en: 'Durian', fil: 'Duryan' });
    expect((await fake.catalog()).kinds[0]).toMatchObject({ itemId: durian.id, names: { en: 'Native', ceb: 'Lumad' } });
  });

  test('follow a merge', async () => {
    fake.expireSession(); // so only the catalogue can correct them
    const other = item({ names: { en: 'King of fruits' } });
    const c = await fake.catalog();
    translate({ fil: 'Duryan' }, other.id);
    vi.spyOn(fake, 'catalog').mockResolvedValue({ ...c, items: [...c.items, { ...other, mergedInto: durian.id }] });
    await sync(fake);
    expect(getState().newNames).toEqual([{ type: 'item', id: durian.id, names: { fil: 'Duryan' } }]);
  });

  test('stop waiting when someone else was first or the owner hid the item', async () => {
    await fake.addNames('item', durian.id, { fil: 'Una' });
    translate({ fil: 'Duryan' });
    translate({ ceb: 'Baboy' }, pork.id);
    await fake.ownerSetHidden('item', pork.id, true);
    expect(await sync(fake)).toBe('ok');
    expect(getState().newNames).toEqual([]);
    expect(await known(durian.id)).toEqual({ en: 'Durian', fil: 'Una' });
    expect(await known(pork.id)).toEqual({ en: 'Pork' });
  });

  test('stay readable when the signal drops before the catalogue arrives', async () => {
    translate({ fil: 'Duryan' });
    vi.spyOn(fake, 'catalog').mockRejectedValueOnce(new Offline('no signal'));
    expect(await sync(fake)).toBe('offline');
    expect(getState().newNames).toHaveLength(1);
    expect(await sync(fake)).toBe('ok');
    expect(getState().newNames).toEqual([]);
  });

  test('hold up signing out until they are sent', async () => {
    translate({ fil: 'Duryan' });
    fake.offline = true;
    expect(await signOut(fake)).toBe('unsent');
    fake.offline = false;
    expect(await signOut(fake)).toBe('done');
    expect(await known(durian.id)).toEqual({ en: 'Durian', fil: 'Duryan' });
  });

  test('are gone from a cleared phone', () => {
    translate({ fil: 'Duryan' });
    clearPhone();
    expect(getState().newNames).toEqual([]);
  });
});

test('receipts deleted on another phone disappear; unsent ones stay', async () => {
  await signInA();
  const gone = seedLocalReceipt();
  await sync(fake);
  await fake.deleteList(gone.id);
  const unsent = seedLocalReceipt();
  vi.spyOn(fake, 'saveList').mockRejectedValue(new Error('refused'));
  expect(await sync(fake)).toBe('failed');
  expect(getState().lists.map(l => l.id)).toEqual([unsent.id]);
});

test('a receipt deleted here is deleted on the server and does not come back', async () => {
  await signInA();
  const l = seedLocalReceipt();
  await sync(fake);
  update(s => ({ ...s, lists: [], deletedListIds: [l.id] }));
  await sync(fake);
  expect(await fake.myLists()).toEqual([]);
  expect(getState()).toMatchObject({ lists: [], deletedListIds: [] });
});

test('open lists from two phones become one, and the merged one is sent', async () => {
  await signInA();
  await fake.saveList(list({ lines: [line({ itemId: pork.id, wanted: 2 })] }));
  seedList({ lines: [line({ itemId: pork.id, wanted: 3 })], updatedAt: '2026-12-25T01:00:00.000Z' });
  expect(await sync(fake)).toBe('ok');
  const server = await fake.myLists();
  expect(server.map(l => l.lines.map(x => x.wanted))).toEqual([[3, 2]]);
  expect(getState().lists).toMatchObject([{ id: server[0].id, dirty: false }]);
});

describe('a phone that still has a finished receipt as its open list', () => {
  const setUp = async () => {
    await signInA();
    const [a, b] = [bought(), line({ itemId: pork.id, wanted: 7 })];
    const l = seedList({ lines: [a] });
    await sync(fake);
    const receipt = { ...l, finished: true, updatedAt: '2026-12-25T02:00:00.000Z' };
    return { l, a, b, receipt };
  };
  const check = async (id: string, a: string, b: string) => {
    expect(await saved(id)).toMatchObject({ finished: true, lines: [{ id: a }] });
    const open = (await fake.myLists()).filter(x => !x.finished);
    expect(open).toMatchObject([{ lines: [{ wanted: 7 }] }]);
    expect(open[0].id).not.toBe(id);
    expect(open[0].lines[0].id).not.toBe(b);
    expect(getState().lists.map(x => x.id).sort()).toEqual([id, open[0].id].sort());
  };

  test('keeps its additions on a new list', async () => {
    const { l, a, b, receipt } = await setUp();
    await fake.saveList(receipt);
    edit(l.id, { lines: [a, b] });
    expect(await sync(fake)).toBe('ok');
    await check(l.id, a.id, b.id);
  });

  test('keeps them even when the other phone finishes at the same moment', async () => {
    const { l, a, b, receipt } = await setUp();
    edit(l.id, { lines: [a, b] });
    const save = fake.saveList;
    vi.spyOn(fake, 'saveList').mockImplementationOnce(async x => { await save(receipt); return save(x); });
    await sync(fake);
    await sync(fake);
    await check(l.id, a.id, b.id);
  });

  test('just takes the receipt when it added nothing', async () => {
    const { l, a, receipt } = await setUp();
    await fake.saveList(receipt);
    edit(l.id, { lines: [a] });
    await sync(fake);
    expect(getState().lists).toMatchObject([{ id: l.id, finished: true, dirty: false }]);
  });
});

describe('two phones with the same open list', () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 11, 25, hour));
  const setUp = async () => {
    await signInA();
    const l = seedList({ lines: [bought(), line({ itemId: pork.id, wanted: 7 })] });
    await sync(fake);
    return l;
  };
  const finishHere = (l: ShoppingList, hour: number) => {
    const { receipt, next } = finish(l, true, at(hour));
    update(s => ({ ...s, lists: [receipt, ...s.lists.map(x => x.id === l.id ? next : x)] }));
    return receipt;
  };
  const wanted = (l: ShoppingList) => l.lines.map(x => x.wanted);

  test.each([[1, 'before'], [3, 'after']])('a receipt finished offline survives an edit made %i h in, %s it', async hour => {
    const l = await setUp();
    const receipt = finishHere(l, 2);
    await fake.saveList({ ...l, lines: [...l.lines, line({ itemId: pork.id, wanted: 8 })], updatedAt: at(hour).toISOString() });
    expect(await sync(fake)).toBe('ok');
    expect(await saved(receipt.id)).toMatchObject({ finished: true, lines: [{ paid: 36500 }] });
    expect(getState().lists.map(x => x.id)).toContain(receipt.id);
  });

  test.each([1, 3])('both finish, this one at hour %i: both receipts are kept', async hour => {
    const l = await setUp();
    const theirs = finish(l, true, at(2));
    await fake.saveList(theirs.receipt);
    await fake.saveList(theirs.next);
    const mine = finishHere(l, hour);
    expect(await sync(fake)).toBe('ok');
    const server = await fake.myLists();
    expect(server.filter(x => x.finished).map(x => x.id).sort()).toEqual([mine.id, theirs.receipt.id].sort());
    expect(server.filter(x => !x.finished).map(wanted)).toEqual([[7]]);
    expect(getState().lists).toHaveLength(3);
  });

  test('what a stale phone added is kept when the other has finished since', async () => {
    const l = await setUp();
    const { receipt, next } = finish(l, true, at(2));
    update(s => ({ ...s, lists: [{ ...l, lines: [l.lines[1], line({ itemId: pork.id, wanted: 9 })], updatedAt: at(1).toISOString(), dirty: true }] }));
    await fake.saveList(receipt);
    await fake.saveList(next);
    expect(await sync(fake)).toBe('ok');
    expect(wanted((await saved(l.id))!)).toEqual([7, 9]);
    expect(getState().lists.every(x => !x.dirty)).toBe(true);
  });
});

test("first sign-in adds this phone's receipts and asks before sharing", async () => {
  seedLocalReceipt({ shared: false });
  expect(await signInA()).toBe('done');
  expect(await fake.myLists()).toHaveLength(1);
  expect((await fake.catalog()).prices).toHaveLength(0);
  expect(getState().askToShare).toBe(true);
  answerShare(true);
  await sync(fake);
  expect((await fake.catalog()).prices).toHaveLength(1);
  expect(getState().askToShare).toBe(false);
});

test('answering yes never shares a receipt made private on another phone', async () => {
  await signInA();
  const secret = list({ finished: true, shared: false, lines: [bought()] });
  await fake.saveList(secret);
  clearPhone();
  const mine = seedLocalReceipt({ shared: false });
  await signInA();
  expect(getState().olderReceiptIds).toEqual([mine.id]);
  answerShare(true);
  await sync(fake);
  expect((await saved(mine.id))!.shared).toBe(true);
  expect((await saved(secret.id))!.shared).toBe(false);
});

test('answering no keeps them private, and no receipts means no question', async () => {
  await signInA();
  expect(getState().askToShare).toBe(false);
  await signOut(fake);
  seedLocalReceipt({ shared: false });
  await signInA();
  answerShare(false);
  await sync(fake);
  expect(getState()).toMatchObject({ askToShare: false, lists: [{ shared: false }] });
});

test("a second person never receives the first person's receipts, and is warned first", async () => {
  await signInA();
  seedLocalReceipt();
  fake.expireSession();
  expect(await signIn(fake, 'b@example.com', '123456')).toBe('otherUnsent');
  await sync(fake);
  expect(await fake.myLists()).toEqual([]);
  expect(getState().lists.some(l => l.finished)).toBe(true);
  await replaceAccount(fake);
  expect(await fake.myLists()).toEqual([]);
  expect(getState().lists.some(l => l.finished)).toBe(false);
  const mine = seedLocalReceipt();
  await replaceAccount(fake); // tapped twice
  expect(await saved(mine.id)).toBeTruthy();
});

test("a second person starts clean when everything of the first person's was sent", async () => {
  await signInA();
  seedLocalReceipt();
  await sync(fake);
  fake.expireSession();
  expect(await signIn(fake, 'b@example.com', '123456')).toBe('done');
  expect(getState().lists).toEqual([]);
  expect(await fake.myLists()).toEqual([]);
});

test('the account changing midway stops the sending', async () => {
  await signInA();
  seedLocalReceipt();
  seedLocalReceipt();
  const save = fake.saveList;
  vi.spyOn(fake, 'saveList').mockImplementationOnce(async x => {
    const reply = await save(x);
    await fake.verifyCode('b@example.com', '123456'); // as another tab would
    return reply;
  });
  expect(await sync(fake)).toBe('failed');
  expect(await fake.myLists()).toEqual([]);
  expect(getState().lists).toHaveLength(2);
});

test('an expired session keeps receipts on the phone', async () => {
  await signInA();
  seedLocalReceipt();
  fake.expireSession();
  const save = vi.spyOn(fake, 'saveList');
  expect(await sync(fake)).toBe('ok');
  expect(save).not.toHaveBeenCalled();
  expect(getState().lists).toHaveLength(1);
  await signInA();
  expect(await fake.myLists()).toHaveLength(1);
});

test('a wrong code changes nothing', async () => {
  seedLocalReceipt();
  await expect(signIn(fake, 'a@example.com', '000000')).rejects.toThrow();
  expect(getState()).toMatchObject({ accountId: null, lists: [{}] });
  expect(await sync(fake)).toBe('ok'); // and later syncs still run
});

test('sign-out clears the phone, but refuses while receipts are unsent', async () => {
  await signInA();
  seedLocalReceipt();
  update(s => ({ ...s, lang: 'ceb' }));
  fake.offline = true;
  expect(await signOut(fake)).toBe('unsent');
  expect(getState().lists).toHaveLength(1);
  fake.offline = false;
  expect(await signOut(fake)).toBe('done');
  expect(getState()).toMatchObject({ lang: 'ceb', accountId: null, lists: [], catalog: { items: [pork] } });
  expect(await fake.userId()).toBeNull();
});

test('a receipt finished while signing out is kept', async () => {
  await signInA();
  const leave = fake.signOut;
  vi.spyOn(fake, 'signOut').mockImplementationOnce(async () => { await leave(); seedLocalReceipt(); });
  expect(await signOut(fake)).toBe('unsent');
  expect(getState()).toMatchObject({ accountId: 'a@example.com', lists: [{ dirty: true }] });
});

test('prices over the daily limit are counted for the shopper', async () => {
  await signInA();
  seedLocalReceipt();
  seedList(); // an open list says nothing about the limit
  const save = fake.saveList;
  vi.spyOn(fake, 'saveList').mockImplementation(async l => { await save(l); return { held: l.finished ? 2 : 0 }; });
  await sync(fake);
  expect(getState().heldCount).toBe(2);
  await sync(fake);
  expect(getState().heldCount).toBe(2);
});

test('only one sync runs at a time', async () => {
  let running = 0, most = 0;
  const catalog = fake.catalog;
  vi.spyOn(fake, 'catalog').mockImplementation(async () => {
    most = Math.max(most, ++running);
    await new Promise(r => setTimeout(r, 5));
    running--;
    return catalog();
  });
  expect(await Promise.all([sync(fake), sync(fake), sync(fake)])).toEqual(['ok', 'ok', 'ok']);
  expect(most).toBe(1);
});

describe('mobile data', () => {
  const watch = () => ({ catalog: vi.spyOn(fake, 'catalog'), myLists: vi.spyOn(fake, 'myLists'), save: vi.spyOn(fake, 'saveList') });
  const wait = (ms: number) => vi.useFakeTimers({ now: Date.now() + ms, toFake: ['Date'] });

  test('a change is sent without fetching all prices or old receipts again, until those here are 5 minutes old', async () => {
    await signInA();
    const open = seedList({ lines: [line({ itemId: pork.id })] });
    seedLocalReceipt();
    await sync(fake);
    const calls = watch();
    edit(open.id, { lines: [line({ itemId: pork.id, wanted: 2 })] });
    expect(await sync(fake, true)).toBe('ok');
    expect(calls.save).toHaveBeenCalledTimes(1);
    expect(calls.catalog).not.toHaveBeenCalled();
    expect(calls.myLists.mock.calls).toEqual([[[open.id]]]);
    expect((await saved(open.id))!.lines).toMatchObject([{ wanted: 2 }]);
    wait(5 * 60_000 + 1000);
    expect(await sync(fake, true)).toBe('ok');
    expect(calls.catalog).toHaveBeenCalledTimes(1);
  });

  test('a visitor who comes back to the app soon fetches nothing', async () => {
    await sync(fake);
    const calls = watch();
    expect(await sync(fake, true)).toBe('ok');
    expect(calls.catalog).not.toHaveBeenCalled();
  });

  test('what was added to the open list on another phone still arrives', async () => {
    await signInA();
    const open = seedList({ lines: [line({ itemId: pork.id })] });
    await sync(fake);
    const theirs = { ...open, lines: [...open.lines, line({ itemId: pork.id, wanted: 9 })], updatedAt: '2026-12-25T01:00:00.000Z' };
    await fake.saveList(theirs);
    const calls = watch();
    expect(await sync(fake, true)).toBe('ok');
    expect(getState().lists).toMatchObject([{ id: open.id, dirty: false, lines: [{ wanted: 1 }, { wanted: 9 }] }]);
    expect(calls.catalog).not.toHaveBeenCalled();
    // A food this phone has never seen needs its name too.
    const squash = item({ names: { en: 'Squash' } });
    await fake.addItem(squash, 'en');
    await fake.saveList({ ...theirs, lines: [line({ itemId: squash.id })], updatedAt: '2026-12-25T02:00:00.000Z' });
    expect(await sync(fake, true)).toBe('ok');
    expect(getState().catalog!.items.map(i => i.id)).toContain(squash.id);
  });

  test.each(['a new name', 'a refused older copy'])('%s fetches everything at once', async what => {
    await signInA();
    const receipt = seedLocalReceipt();
    await sync(fake);
    if (what === 'a new name') update(s => ({ ...s, newItems: [item({ names: { en: 'Squash' } })] }));
    else {
      await fake.saveList({ ...receipt, lines: [], updatedAt: '2026-12-25T03:00:00.000Z' });
      edit(receipt.id, { updatedAt: '2026-12-25T01:00:00.000Z' });
    }
    const calls = watch();
    expect(await sync(fake, true)).toBe('ok');
    expect(calls.catalog).toHaveBeenCalledTimes(1);
    expect(getState()).toMatchObject({ newItems: [], lists: [{ lines: what === 'a new name' ? [{}] : [] }] });
  });

  test('someone who asks for everything gets it, also while a small one waits', async () => {
    await sync(fake);
    const calls = watch();
    await Promise.all([sync(fake, true), sync(fake), sync(fake, true)]);
    expect(calls.catalog).toHaveBeenCalledTimes(1);
    await sync(fake, true);
    expect(calls.catalog).toHaveBeenCalledTimes(1);
  });
});

test('startSync sends 2 seconds after a change, on reconnecting, and does not loop on a refusal', async () => {
  await signInA();
  vi.useFakeTimers();
  const catalog = vi.spyOn(fake, 'catalog');
  const save = vi.spyOn(fake, 'saveList').mockRejectedValue(new Error('refused'));
  startSync(fake);
  await vi.advanceTimersByTimeAsync(0);
  expect(catalog).toHaveBeenCalledTimes(1);
  seedLocalReceipt();
  await vi.advanceTimersByTimeAsync(1900);
  expect(save).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(save).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledTimes(3);
});

test('the made-up market has current dates', async () => {
  const { prices } = await fakeRemote().catalog();
  expect(prices.some(p => p.date === today())).toBe(true);
  expect(prices.every(p => p.date <= today() && p.date >= addDays(today(), -60) && !('daysAgo' in p))).toBe(true);
});

test("another person's photos that cannot be deleted keep everything of theirs, until it works", async () => {
  const disk = memoryDisk();
  await loadPhotos(disk);
  await signInA();
  await saveOwnPhoto(meatStall.id, jpeg());
  const receipt = seedLocalReceipt({ dirty: false });
  expect(await signIn(fake, 'b@example.com', '123456')).toBe('otherUnsent');
  vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('blocked'));
  await expect(replaceAccount(fake)).rejects.toThrow('blocked');
  expect(getState()).toMatchObject({ accountId: 'a@example.com', lists: [{ id: receipt.id }] });
  await replaceAccount(fake);
  expect(getState()).toMatchObject({ accountId: 'b@example.com', lists: [] });
  expect(disk.rows.size).toBe(0);
});
