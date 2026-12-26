import { useEffect, useSyncExternalStore } from 'react';
import { placeKey } from '../core/photos';
import type { Photo } from '../types';
import { getState, useStore } from './local';
import { Offline, type Remote } from './remote';

/** Where photos are kept on this phone. The shopper's own are never sent anywhere. */
export interface PhotoDisk { all(): Promise<Photo[]>; put(p: Photo): Promise<void>; remove(ids: string[]): Promise<void>; clear(): Promise<void> }

/** Opens a connection for each job, because iPhones drop them while the app is in the background. */
async function inDatabase<T>(mode: IDBTransactionMode, job: (rows: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await new Promise<IDBDatabase>((done, failed) => {
    // The app's first name: a new one would lose the photos already on people's phones.
    const opening = indexedDB.open('searchmy-photos', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('photos', { keyPath: 'id' });
    opening.onsuccess = () => done(opening.result);
    opening.onerror = () => failed(opening.error);
  });
  try {
    return await new Promise<T>((done, failed) => {
      const work = db.transaction('photos', mode);
      const request = job(work.objectStore('photos'));
      work.oncomplete = () => done(request?.result as T);
      work.onabort = () => failed(work.error); // any failure ends here, also a full phone
    });
  } finally {
    db.close();
  }
}

export const indexedDbDisk: PhotoDisk = {
  all: () => inDatabase('readonly', rows => rows.getAll()),
  async put(p) { await inDatabase('readwrite', rows => rows.put(p)); },
  remove: ids => inDatabase('readwrite', rows => ids.forEach(id => rows.delete(id))),
  async clear() { await inDatabase('readwrite', rows => rows.clear()); },
};

// shortcut: every photo is held in memory, load them one at a time past about 200
let photos: Photo[] = [];
let disk = indexedDbDisk;
let loaded: Promise<void> = Promise.resolve();
let unreadable = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const show = (next: Photo[]) => { photos = next; listeners.forEach(l => l()); };

export const getPhotos = () => photos;
export const usePhotos = () => useSyncExternalStore(subscribe, getPhotos);

async function read(): Promise<void> {
  try {
    const all = await disk.all();
    unreadable = false;
    show(all);
  } catch (e) { // blocked storage, or one damaged photo: the app works without photos
    console.error('the photos could not be read', e);
    unreadable = true;
    show(photos);
  }
}

/** Tries once more if they could not be read before. */
async function readIfNeeded(): Promise<void> {
  await loaded;
  if (unreadable) await (loaded = read());
}

// Another tab may have signed out meanwhile.
const readAgain = () => { if (document.visibilityState === 'visible') loaded = read(); };

export function loadPhotos(from: PhotoDisk = indexedDbDisk): Promise<void> {
  disk = from;
  document.addEventListener('visibilitychange', readAgain);
  return loaded = read();
}

// What is shown changes only after the disk has, so a failure loses nothing.
async function add(p: Photo): Promise<void> {
  await disk.put(p);
  show([...photos.filter(x => x.id !== p.id), p]);
}

async function remove(gone: Photo[]): Promise<void> {
  if (!gone.length) return;
  const ids = gone.map(p => p.id);
  await disk.remove(ids);
  show(photos.filter(p => !ids.includes(p.id)));
}

const own = () => photos.filter(p => p.mine);
const ownAt = (placeId: string) => own().filter(p => placeKey(getState(), p.placeId) === placeKey(getState(), placeId));

/** null when they could not be read, so there may be some. */
const count = (): number | null => unreadable ? null : own().length;

/** For the screen: 0 until the photos are loaded. */
export const useOwnPhotoCount = () => useSyncExternalStore(subscribe, count);

export async function ownPhotoCount(): Promise<number | null> {
  await readIfNeeded();
  return count();
}

/** Takes the place of an older one. Rejects when the phone is full; the older one is then still there. */
export async function saveOwnPhoto(placeId: string, jpeg: string): Promise<void> {
  await loaded;
  const isFirst = !own().length;
  const photo: Photo = { id: crypto.randomUUID(), placeId, mine: true, at: new Date().toISOString(), jpeg };
  await add(photo);
  if (isFirst) void navigator.storage?.persist?.().catch(() => {}); // so the browser does not clear them to save space
  await remove(ownAt(placeId).filter(p => p.id !== photo.id))
    .catch(e => console.error('an older photo was left behind', e)); // the newest is shown, so all is well
}

export async function removeOwnPhoto(placeId: string): Promise<void> {
  await loaded;
  await remove(ownAt(placeId));
}

/** False when some may be left, because they could be neither read nor deleted. Rejects when known ones could not be deleted. */
export async function clearOwnPhotos(): Promise<boolean> {
  await readIfNeeded();
  if (count() !== null) {
    await remove(own());
    return true;
  }
  try {
    await disk.clear(); // photos of stores go too, and are fetched again
  } catch (e) {
    console.error('photos may be left on this phone', e);
    return false;
  }
  unreadable = false;
  show([]);
  return true;
}

const fetching = new Set<string>();

/** Keeps the public photos of these places for when there is no signal, and drops any that are no longer public. Never rejects. */
export async function fetchStorePhotos(r: Remote, placeIds: string[]): Promise<void> {
  await loaded;
  const listed = () => getState().catalog?.photos ?? [];
  const isPublic = (id: string) => listed().some(p => p.id === id);
  try {
    await remove(photos.filter(p => !p.mine && !isPublic(p.id)));
    const asked = new Set(placeIds.map(id => placeKey(getState(), id)));
    for (const { id, placeId, date } of listed()) {
      if (!asked.has(placeKey(getState(), placeId)) || fetching.has(id) || photos.some(p => p.id === id)) continue;
      fetching.add(id);
      try {
        const jpeg = await r.storePhoto(id).catch((e: unknown) => {
          if (e instanceof Offline) throw e;
          console.error('a photo of a store could not be fetched', e); // the others still may
          return null;
        });
        // Its store may have been removed meanwhile.
        if (jpeg && isPublic(id)) await add({ id, placeId, mine: false, at: date, jpeg });
      } finally {
        fetching.delete(id);
      }
    }
  } catch (e) { // the next call tries again
    if (!(e instanceof Offline)) console.error('the photos of stores could not be updated', e);
  }
}

/** `placeIds` joined with commas, so this runs when the places or the shared list change, and not on every key typed. */
export function useStorePhotos(r: Remote, placeIds: string): void {
  const catalog = useStore(s => s.catalog);
  useEffect(() => { void fetchStorePhotos(r, placeIds.split(',')); }, [r, catalog, placeIds]);
}
