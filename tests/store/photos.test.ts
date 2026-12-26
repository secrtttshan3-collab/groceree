// @vitest-environment jsdom
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update, updateOpenList } from '../../src/store/local';
import { clearOwnPhotos, fetchStorePhotos, getPhotos, loadPhotos, ownPhotoCount, removeOwnPhoto, saveOwnPhoto } from '../../src/store/photos';
import { Offline } from '../../src/store/remote';
import { signIn, sync } from '../../src/store/sync';
import type { Photo } from '../../src/types';
import { jpeg, line, stall } from '../make';
import { memoryDisk } from '../photos';

let disk: ReturnType<typeof memoryDisk>;
let fake: ReturnType<typeof fakeRemote>;

beforeEach(async () => {
  disk = memoryDisk();
  await loadPhotos(disk);
  fake = fakeRemote();
});
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); reset(); await loadPhotos(memoryDisk()); });

const kept = () => [...disk.rows.values()];
/** What the shared list says about photos of stores. */
const listed = (...photos: { id: string; placeId: string }[]) => update(s => ({
  ...s, catalog: { market: { name: 'Market', lat: 10.3, lng: 123.9, sections: [] }, items: [], kinds: [], prices: [],
    places: [stall({ id: 'nine' }), stall({ id: 'ten' })], photos: photos.map(p => ({ ...p, date: '2026-12-20' })) },
}));
const NINE = { id: 'p9', placeId: 'nine' }, TEN = { id: 'p10', placeId: 'ten' };
const ofStore = (o: Partial<Photo> = {}): Photo => ({ ...NINE, mine: false, at: '2026-12-20', jpeg: jpeg('s'), ...o });

test('a new photo takes the place of the old one, on the disk too', async () => {
  await saveOwnPhoto('nine', jpeg('old'));
  await saveOwnPhoto('ten', jpeg('ten'));
  await saveOwnPhoto('nine', jpeg('new'));
  for (const photos of [getPhotos(), kept()]) {
    expect(photos.map(p => [p.placeId, p.jpeg, p.mine])).toEqual([['ten', jpeg('ten'), true], ['nine', jpeg('new'), true]]);
  }
});

test('when the phone is full, saving rejects and the old photo stays', async () => {
  await saveOwnPhoto('nine', jpeg('old'));
  disk.full = true;
  await expect(saveOwnPhoto('nine', jpeg('new'))).rejects.toThrow('full');
  for (const photos of [getPhotos(), kept()]) expect(photos).toMatchObject([{ jpeg: jpeg('old') }]);
});

test('photos are there again after loading', async () => {
  await saveOwnPhoto('nine', jpeg());
  await loadPhotos(memoryDisk());
  expect(getPhotos()).toEqual([]);
  await loadPhotos(disk);
  expect(getPhotos()).toMatchObject([{ placeId: 'nine', jpeg: jpeg() }]);
});

test('counting waits until the photos are loaded', async () => {
  const slow = memoryDisk([ofStore(), ofStore({ id: 'own', mine: true })]);
  void loadPhotos(slow);
  expect(await ownPhotoCount()).toBe(1);
});

describe('photos that could not be read', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    disk = memoryDisk([ofStore({ id: 'own', mine: true })]);
  });

  test('are read again before they are counted', async () => {
    vi.spyOn(disk, 'all').mockRejectedValueOnce(new Error('blocked'));
    await loadPhotos(disk);
    expect(await ownPhotoCount()).toBe(1);
  });

  test('are read again before they are deleted', async () => {
    vi.spyOn(disk, 'all').mockRejectedValueOnce(new Error('blocked'));
    await loadPhotos(disk);
    expect(await clearOwnPhotos()).toBe(true);
    expect(kept()).toEqual([]);
  });

  test('are not counted as none, and can still be deleted', async () => {
    vi.spyOn(disk, 'all').mockRejectedValue(new Error('one is damaged'));
    await loadPhotos(disk);
    expect(await ownPhotoCount()).toBeNull();
    expect(await clearOwnPhotos()).toBe(true);
    expect(kept()).toEqual([]);
    expect(await ownPhotoCount()).toBe(0);
  });

  test('are not forgotten when a new one is taken, and none stay on the screen', async () => {
    vi.spyOn(disk, 'all').mockRejectedValue(new Error('blocked'));
    await loadPhotos(disk);
    await saveOwnPhoto('nine', jpeg());
    expect(await ownPhotoCount()).toBeNull();
    expect(await clearOwnPhotos()).toBe(true);
    for (const photos of [getPhotos(), kept()]) expect(photos).toEqual([]);
  });

  test('hold nothing up when they cannot be deleted either, but are not called deleted', async () => {
    vi.spyOn(disk, 'all').mockRejectedValue(new Error('blocked'));
    vi.spyOn(disk, 'clear').mockRejectedValue(new Error('blocked'));
    await loadPhotos(disk);
    expect(await clearOwnPhotos()).toBe(false);
  });
});

test('removing takes away only the own photo of that place', async () => {
  await loadPhotos(disk = memoryDisk([ofStore()]));
  await saveOwnPhoto('nine', jpeg());
  await saveOwnPhoto('ten', jpeg());
  await removeOwnPhoto('nine');
  for (const photos of [getPhotos(), kept()]) expect(photos).toMatchObject([{ id: 'p9' }, { placeId: 'ten' }]);
});

test('clearing removes own photos and keeps those of stores', async () => {
  await loadPhotos(disk = memoryDisk([ofStore()]));
  await saveOwnPhoto('nine', jpeg());
  await saveOwnPhoto('ten', jpeg());
  await clearOwnPhotos();
  for (const photos of [getPhotos(), kept()]) expect(photos).toEqual([ofStore()]);
});

test('photos that cannot be deleted stay in sight too', async () => {
  await saveOwnPhoto('nine', jpeg());
  vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('blocked'));
  await expect(clearOwnPhotos()).rejects.toThrow('blocked');
  expect(getPhotos()).toHaveLength(1);
});

test('what another tab did is seen when the page is looked at again', async () => {
  await saveOwnPhoto('nine', jpeg());
  disk.rows.clear();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(await ownPhotoCount()).toBe(0);
});

test('the phone is asked to keep its data once there is a photo', async () => {
  const persist = vi.fn(async () => false);
  vi.stubGlobal('navigator', { ...navigator, storage: { persist } });
  await saveOwnPhoto('nine', jpeg());
  await saveOwnPhoto('ten', jpeg());
  expect(persist).toHaveBeenCalledTimes(1);
});

test('photos of stores are fetched once for the places asked, and work without a signal after that', async () => {
  listed(NINE, TEN);
  const spy = vi.spyOn(fake, 'storePhoto').mockImplementation(async id => jpeg(id));
  await Promise.all([fetchStorePhotos(fake, ['nine']), fetchStorePhotos(fake, ['nine'])]);
  spy.mockRejectedValue(new Offline());
  await fetchStorePhotos(fake, ['nine']);
  expect(spy).toHaveBeenCalledTimes(1);
  for (const photos of [getPhotos(), kept()]) expect(photos).toEqual([{ ...NINE, mine: false, at: '2026-12-20', jpeg: jpeg('p9') }]);
});

test('a photo that is no longer in the catalogue is deleted', async () => {
  await loadPhotos(disk = memoryDisk([ofStore(), ofStore({ id: 'own', mine: true })]));
  listed(TEN);
  await fetchStorePhotos(fake, []);
  for (const photos of [getPhotos(), kept()]) expect(photos).toMatchObject([{ id: 'own' }]);
});

test('a photo whose store is removed while it downloads is not kept', async () => {
  listed(NINE);
  vi.spyOn(fake, 'storePhoto').mockImplementation(async () => { listed(); return jpeg(); });
  await fetchStorePhotos(fake, ['nine']);
  for (const photos of [getPhotos(), kept()]) expect(photos).toEqual([]);
});

test('no signal is not an error, and the next call tries again', async () => {
  const error = vi.spyOn(console, 'error');
  listed(NINE);
  vi.spyOn(fake, 'storePhoto').mockRejectedValueOnce(new Offline()).mockResolvedValue(jpeg());
  await fetchStorePhotos(fake, ['nine']);
  expect(getPhotos()).toEqual([]);
  await fetchStorePhotos(fake, ['nine']);
  expect(getPhotos()).toHaveLength(1);
  expect(error).not.toHaveBeenCalled();
});

test('a photo that cannot be fetched does not hold back the others', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  listed(NINE, TEN);
  vi.spyOn(fake, 'storePhoto').mockImplementation(async id => { if (id === 'p9') throw new Error('refused'); return jpeg(); });
  await fetchStorePhotos(fake, ['nine', 'ten']);
  for (const photos of [getPhotos(), kept()]) expect(photos).toMatchObject([TEN]);
});

test('without a signal, or on a full phone, the others are not fetched for nothing', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  listed(NINE, TEN);
  const spy = vi.spyOn(fake, 'storePhoto').mockRejectedValue(new Offline());
  await fetchStorePhotos(fake, ['nine', 'ten']);
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockResolvedValue(jpeg());
  disk.full = true;
  await fetchStorePhotos(fake, ['nine', 'ten']);
  expect(spy).toHaveBeenCalledTimes(2);
});

test('a photo of the shopper is never sent', async () => {
  const calls: unknown[][] = [];
  for (const [name, fn] of Object.entries(fake)) {
    if (typeof fn === 'function') Object.assign(fake, { [name]: (...args: unknown[]) => { calls.push([name, ...args]); return fn(...args); } });
  }
  await signIn(fake, 'a@example.com', '123456');
  const place = stall({ label: 'New stall' });
  update(s => ({ ...s, newPlaces: [place] }));
  updateOpenList(l => ({ ...l, lines: [line({ itemId: getState().catalog!.items[0].id, placeId: place.id })] }));
  await saveOwnPhoto(place.id, jpeg('secret'));
  expect(await sync(fake)).toBe('ok');
  await fetchStorePhotos(fake, [place.id]);
  expect(calls.map(([name]) => name)).toEqual(expect.arrayContaining(['addPlace', 'saveList']));
  expect(JSON.stringify(calls)).not.toContain(jpeg('secret'));
});
