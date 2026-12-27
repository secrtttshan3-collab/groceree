import { REFRESH_MS } from '../config';
import { stampAfter } from '../core/dates';
import { resolve } from '../core/names';
import { mergeOpen } from '../core/receipts';
import type { AppState, Catalog, Lang, Line, NewName, ShoppingList } from '../types';
import { getState, subscribe, update } from './local';
import { clearOwnPhotos, ownPhotoCount } from './photos';
import { Offline, type Remote } from './remote';

export type SyncResult = 'ok' | 'offline' | 'failed';

/** Names everything not yet on the server; empty when all is sent. */
const unsent = (s: AppState): string => [
  ...s.lists.filter(l => l.dirty).map(l => l.id + l.updatedAt),
  ...[...s.newItems, ...s.newKinds, ...s.newPlaces].map(x => x.id),
  ...s.newNames.map(n => n.id + JSON.stringify(n.names)),
  ...s.deletedListIds,
].join();

export const hasUnsent = (s: AppState): boolean => unsent(s) !== '';

// One at a time: a sync must not run while the account is changing.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = last.then(job);
  last = run.catch(() => {});
  return run;
}

async function isMine(r: Remote): Promise<boolean> {
  const id = await r.userId();
  return id !== null && id === getState().accountId;
}

async function mustBeMine(r: Remote): Promise<void> {
  if (!await isMine(r)) throw new Error('the account changed during a sync'); // in another tab
}

const mapLines = (s: AppState, fn: (l: Line) => Line): ShoppingList[] => s.lists.map(l => ({ ...l, lines: l.lines.map(fn) }));

/**
 * The server ignores an open list when its own copy is newer or finished. Keeps what this phone added:
 * on the newer copy, or on a new list because a receipt is never reopened.
 * `sent` holds the open lists the server was just given, and may have ignored.
 */
function keepAdditions(lists: ShoppingList[], server: ShoppingList[], sent: Set<string>): ShoppingList[] {
  const copies = new Map(server.map(l => [l.id, l]));
  return lists.flatMap(l => {
    const copy = copies.get(l.id);
    if (!copy || l.finished || !(copy.finished || copy.updatedAt > l.updatedAt)) return [l];
    if (!l.dirty && !sent.has(l.id)) return [copy]; // nothing was added here
    const there = new Set(copy.lines.map(x => x.id));
    const added = l.lines.filter(x => !there.has(x.id));
    if (!added.length) return [copy];
    if (copy.finished) return [{ ...l, id: crypto.randomUUID(), lines: added.map(x => ({ ...x, id: crypto.randomUUID() })), dirty: true }, copy];
    const now = new Date().toISOString();
    // Never older than the server's copy, or a slow clock would have it ignored again.
    return [{ ...copy, lines: [...copy.lines, ...added], dirty: true, updatedAt: now > copy.updatedAt ? now : copy.updatedAt }];
  });
}

/** Shows the new prices and follows merged ids everywhere on this phone. */
function takeCatalog(s: AppState, catalog: Catalog): AppState {
  const merged = <T extends { mergedInto: string | null }>(rows: T[]) => rows.filter(x => x.mergedInto);
  const [items, kinds, places] = [merged(catalog.items), merged(catalog.kinds), merged(catalog.places)];
  const missing = (rows: { id: string }[]) => {
    const known = new Set(rows.map(x => x.id));
    return (x: { id: string }) => !known.has(x.id);
  };
  /** Done once every language has a name, from here or from someone faster, or when the owner hid the item. */
  const stillMissing = (n: NewName): NewName[] => {
    const id = resolve(n.id, n.type === 'item' ? items : kinds);
    const row = (n.type === 'item' ? catalog.items : catalog.kinds).find(x => x.id === id);
    const names = Object.fromEntries(Object.entries(n.names).filter(([lang]) => !row?.names[lang as Lang]));
    return row?.hidden || !Object.keys(names).length ? [] : [{ ...n, id, names }];
  };
  return {
    ...s, catalog, catalogAt: new Date().toISOString(),
    // Kept until now, so a new name could be read even if the signal dropped after sending it.
    newItems: s.newItems.filter(missing(catalog.items)),
    newKinds: s.newKinds.filter(missing(catalog.kinds)).map(k => ({ ...k, itemId: resolve(k.itemId, items) })),
    newPlaces: s.newPlaces.filter(missing(catalog.places)),
    newNames: s.newNames.flatMap(stillMissing),
    lists: mapLines(s, l => ({
      ...l, itemId: resolve(l.itemId, items), kindId: l.kindId && resolve(l.kindId, kinds), placeId: l.placeId && resolve(l.placeId, places),
    })),
  };
}

/** Whether the prices here will do for now: fetched a moment ago, and nothing on this phone or on its lists is newer. */
function isFresh(s: AppState, signedIn: boolean): boolean {
  if (!s.catalog || !s.catalogAt || Math.abs(Date.now() - Date.parse(s.catalogAt)) > REFRESH_MS) return false;
  if (!signedIn) return true;
  if ([s.newItems, s.newKinds, s.newPlaces, s.newNames].some(x => x.length)) return false; // these stay until the prices arrive with them
  const known = new Set([...s.catalog.items, ...s.catalog.kinds, ...s.catalog.places].map(x => x.id));
  return s.lists.every(l => l.finished || l.lines.every(x => [x.itemId, x.kindId, x.placeId].every(id => !id || known.has(id))));
}

/** `light`: only sends, and looks at the open list, unless the prices here are getting old. */
async function exchange(r: Remote, light = false): Promise<SyncResult> {
  const refused = new Set<string>();
  const sent = new Set<string>();
  let wasIgnored = false;

  /** One refused row stays here for next time and does not hold back the rest. */
  async function attempt(id: string, job: () => Promise<void>) {
    await mustBeMine(r);
    try {
      await job();
    } catch (e) {
      if (e instanceof Offline) throw e;
      console.error('refused by the server', e);
      refused.add(id);
    }
  }

  async function send() {
    for (const id of getState().deletedListIds) {
      await attempt(id, async () => {
        await r.deleteList(id);
        update(s => ({ ...s, deletedListIds: s.deletedListIds.filter(x => x !== id) }));
      });
    }

    const rename = <T extends { id: string }>(rows: T[], from: string, id: string) => rows.map(x => x.id === from ? { ...x, id } : x);
    const moved = (s: AppState, from: string, id: string) => from === id ? s.movedIds : { ...s.movedIds, [from]: id };
    for (const i of getState().newItems) {
      await attempt(i.id, async () => {
        const id = await r.addItem(i, Object.keys(i.names)[0] as Lang);
        update(s => ({
          ...s, movedIds: moved(s, i.id, id), newItems: rename(s.newItems, i.id, id), newNames: rename(s.newNames, i.id, id),
          newKinds: s.newKinds.map(k => k.itemId === i.id ? { ...k, itemId: id } : k),
          lists: mapLines(s, l => l.itemId === i.id ? { ...l, itemId: id } : l),
        }));
      });
    }
    for (const k of getState().newKinds) {
      await attempt(k.id, async () => {
        const id = await r.addKind(k);
        update(s => ({ ...s, movedIds: moved(s, k.id, id), newKinds: rename(s.newKinds, k.id, id), newNames: rename(s.newNames, k.id, id), lists: mapLines(s, l => l.kindId === k.id ? { ...l, kindId: id } : l) }));
      });
    }
    // After the items and kinds they may be for. They leave this phone in takeCatalog.
    for (const n of getState().newNames) await attempt(n.id, () => r.addNames(n.type, n.id, n.names));
    for (const p of getState().newPlaces) {
      await attempt(p.id, async () => {
        const id = await r.addPlace(p);
        update(s => ({ ...s, movedIds: moved(s, p.id, id), newPlaces: rename(s.newPlaces, p.id, id), lists: mapLines(s, l => l.placeId === p.id ? { ...l, placeId: id } : l) }));
      });
    }

    // Only the open list: the receipts of years would cost data each time.
    const open = getState().lists.filter(l => !l.finished).map(l => l.id);
    if (open.length) {
      const server = await r.myLists(open);
      await mustBeMine(r);
      update(s => ({ ...s, lists: keepAdditions(s.lists, server, new Set()) }));
    }
    let held: number | null = null;
    for (const l of getState().lists.filter(x => x.dirty)) {
      await attempt(l.id, async () => {
        const reply = await r.saveList(l);
        if (l.finished && l.shared) held = (held ?? 0) + reply.held;
        if (!l.finished) sent.add(l.id);
        if (reply.ignored) wasIgnored = true;
        update(s => ({
          ...s, heldCount: held ?? s.heldCount,
          lists: s.lists.map(x => x.id === l.id && x.updatedAt === l.updatedAt ? { ...x, dirty: false } : x),
        }));
      });
    }
  }

  /** Takes the server's lists, except where this phone has something newer. True if open lists were merged. */
  async function receive(): Promise<boolean> {
    const server = await r.myLists();
    await mustBeMine(r);
    let didMerge = false;
    update(s => {
      const mine = keepAdditions(s.lists, server, sent).filter(l => l.dirty);
      const skip = new Set([...mine.map(l => l.id), ...s.deletedListIds]);
      // Merging a refused list would delete the server's copy of the other one for a list it will not take.
      const stuck = mine.filter(l => refused.has(l.id));
      const { lists, removedIds } = mergeOpen([...mine.filter(l => !refused.has(l.id)), ...server.filter(l => !skip.has(l.id))]);
      didMerge = removedIds.length > 0;
      return { ...s, lists: [...stuck, ...lists], deletedListIds: [...s.deletedListIds, ...removedIds] };
    });
    return didMerge;
  }

  try {
    const signedIn = await isMine(r);
    if (signedIn) await send();
    if (light && !wasIgnored && isFresh(getState(), signedIn)) return refused.size ? 'failed' : 'ok';
    const catalog = await r.catalog();
    update(s => takeCatalog(s, catalog));
    if (signedIn && await receive()) await send();
    return refused.size ? 'failed' : 'ok';
  } catch (e) {
    if (e instanceof Offline) return 'offline';
    console.error('sync failed', e);
    return 'failed';
  }
}

let waiting: Promise<SyncResult> | null = null;
let isLight = false; // the one waiting; everyone who waits for it gets at least what they asked for

/** Sends what is new here and fetches what is new there. Visitors, and people whose session ended, only fetch prices. */
export function sync(r: Remote, light = false): Promise<SyncResult> {
  isLight = light && (isLight || !waiting);
  return waiting ??= inTurn(() => {
    waiting = null;
    return exchange(r, isLight);
  });
}

/** Forgets the person, not the language or the prices. Drops anything unsent, so ask first. Photos are not included: see `clearOwnPhotos`. */
export function clearPhone(): void {
  update(s => ({
    lang: s.lang, catalog: s.catalog, catalogAt: s.catalogAt, accountId: null,
    lists: [], newItems: [], newKinds: [], newPlaces: [], newNames: [], deletedListIds: [], askToShare: false, heldCount: 0,
  }));
}

/** Rejects when the code is wrong or there is no signal. After 'otherUnsent', which also stands for photos, nothing is sent until `replaceAccount`. */
export function signIn(r: Remote, email: string, code: string): Promise<'done' | 'otherUnsent'> {
  return inTurn(async () => {
    const id = await r.verifyCode(email, code);
    const photos = await ownPhotoCount(); // first, so nothing can change between reading the state and clearing it
    const before = getState();
    if (before.accountId && before.accountId !== id) {
      if (unsent(before) || photos !== 0) return 'otherUnsent';
      clearPhone();
    }
    update(s => {
      if (s.accountId) return s;
      const older = s.lists.filter(l => l.finished && !l.shared).map(l => l.id);
      return { ...s, accountId: id, lists: s.lists.map(l => ({ ...l, dirty: true })), askToShare: older.length > 0, olderReceiptIds: older };
    });
    await exchange(r);
    return 'done';
  });
}

/** The shopper agreed to drop the other person's unsent receipts and photos. */
export function replaceAccount(r: Remote): Promise<void> {
  return inTurn(async () => {
    const id = await r.userId();
    if (!id) throw new Error('sign in first');
    if (id !== getState().accountId) {
      await clearOwnPhotos(); // first: if this fails, nothing has changed and it can be tried again
      clearPhone();
      update(s => ({ ...s, accountId: id }));
    }
    await exchange(r);
  });
}

/** Deletes the photos too, so ask first. */
export function signOut(r: Remote): Promise<'done' | 'unsent'> {
  return inTurn(async () => {
    if (unsent(getState())) await exchange(r);
    if (unsent(getState())) return 'unsent';
    await clearOwnPhotos(); // first, as in replaceAccount
    await r.signOut();
    if (unsent(getState())) return 'unsent'; // something was added meanwhile; it is sent at the next sign-in
    clearPhone();
    return 'done';
  });
}

/** Whether to share the prices on receipts made before signing in. */
export function answerShare(yes: boolean): void {
  update(s => ({
    ...s, askToShare: false, olderReceiptIds: [],
    lists: yes ? s.lists.map(l => s.olderReceiptIds?.includes(l.id) ? { ...l, shared: true, dirty: true, updatedAt: stampAfter(l.updatedAt) } : l) : s.lists,
  }));
}

export function startSync(r: Remote): void {
  const go = () => { void sync(r, true); };
  let timer: ReturnType<typeof setTimeout>;
  let seen = unsent(getState());
  subscribe(() => {
    const now = unsent(getState());
    if (now === seen) return; // so a refused row is not sent again and again
    seen = now;
    clearTimeout(timer);
    if (now && getState().accountId) timer = setTimeout(go, 2000);
  });
  window.addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') go(); });
  void sync(r); // all of it when the app opens
}
