import { REPORTERS_TO_HIDE } from '../config';
import { today } from '../core/dates';
import { resolve } from '../core/names';
import { unitType } from '../core/units';
import type { Catalog, Lang, Price, ShoppingList } from '../types';
import dev from './devCatalog.json';
import { Offline, PHOTO_CHANGED, type Remote, type Store } from './remote';

const OWNER = 'owner@example.com';

const devCatalog = () => ({
  ...dev,
  prices: dev.prices.map(({ daysAgo, ...p }) => ({ ...p, date: today(new Date(Date.now() - daysAgo * 86_400_000)) })),
}) as Catalog;

export interface FakeRemote extends Remote {
  offline: boolean;
  /** The next `times` lists are saved, but the reply is lost. */
  failAfterSave(times: number): void;
  expireSession(): void;
}

/**
 * Plain storage without permission rules. The code is always 123456, and owner@example.com is the owner. Photos do have rules, except for their size and type.
 * shortcut: everything is forgotten on reload, so `npm run dev` then drops sent receipts; keep it in sessionStorage if that gets in the way
 */
export function fakeRemote(start: Catalog = devCatalog()): FakeRemote {
  const db = structuredClone(start);
  const tables = { item: db.items, kind: db.kinds, place: db.places };
  const lists = new Map<string, { owner: string | null; list: ShoppingList }>();
  const stores = new Map<string, Store>(); // by the account that runs them
  const pictures = new Map<string, string>(); // of stores, by the photo's id
  const approvals: string[] = []; // photo ids, in the order they were approved
  const reports = new Map<string, Set<string>>();
  const reviewed = new Set([...db.items, ...db.kinds, ...db.places].map(x => x.id));
  const hiddenPrices = new Map<string, boolean>(); // the owner's decisions
  let user: string | null = null;
  let repliesToLose = 0;

  const net = () => { if (fake.offline) throw new Offline('no signal'); };
  const me = () => {
    net();
    if (!user) throw new Error('sign in first');
    return user;
  };
  const current = <T extends { itemId: string; kindId: string | null; placeId: string | null }>(x: T): T => ({
    ...x, itemId: resolve(x.itemId, db.items), kindId: x.kindId && resolve(x.kindId, db.kinds), placeId: x.placeId && resolve(x.placeId, db.places),
  });
  const inStore = (s: Store): Store => ({ ...s, placeId: resolve(s.placeId, db.places), prices: s.prices.map(p => current({ ...p, placeId: s.placeId })) });
  const myStore = () => {
    const store = stores.get(me());
    if (!store) throw new Error('no store');
    return store;
  };
  const holds = (s: Store | undefined, photoId: string) => s?.photo?.id === photoId || s?.waitingPhoto?.id === photoId;
  // By place, so of two stores whose places were merged the photo approved last is left.
  const publicPhotos = () => [...new Map([...stores.values()].map(inStore)
    .filter(s => s.approved && s.photo && !db.places.find(p => p.id === s.placeId)?.hidden)
    .sort((a, b) => approvals.indexOf(a.photo!.id) - approvals.indexOf(b.photo!.id))
    .map(s => [s.placeId, { ...s.photo!, placeId: s.placeId }])).values()];
  function approvePhoto(id: string) {
    const store = [...stores.values()].find(s => s.waitingPhoto?.id === id);
    if (!store) throw new Error(PHOTO_CHANGED);
    store.photo = store.waitingPhoto;
    store.waitingPhoto = null;
    approvals.push(id);
  }
  // Store prices go first, so on the same day a shopper's replaces them.
  const allPrices = (): Price[] => [
    ...[...stores.values()].filter(s => s.approved).flatMap(s => inStore(s).prices),
    ...db.prices,
    ...[...lists.values()].filter(({ list: l }) => l.finished && l.shared).flatMap(({ list: l }) =>
      l.lines.flatMap(({ id, itemId, kindId, placeId, bought, unit, paid }) =>
        bought && paid && placeId ? [{ lineId: id, itemId, kindId, placeId, amount: bought, unit, paid, date: l.date }] : [])),
  ].map(current);
  const reportCount = (lineId: string) => reports.get(lineId)?.size ?? 0;
  const isHidden = (lineId: string) => hiddenPrices.get(lineId) ?? reportCount(lineId) >= REPORTERS_TO_HIDE;
  const find = (type: keyof typeof tables, id: string) => {
    const row = tables[type].find(x => x.id === id);
    if (!row) throw new Error('not found');
    return row;
  };
  const same = (a: string, b: string) => a.replace(/\s/g, '').toLowerCase() === b.replace(/\s/g, '').toLowerCase();
  const shareAName = (a: object, b: object) => Object.values(a).some(x => Object.values(b).some(y => same(x, y)));
  /** The id of the row already there, or of the one just added. */
  function add<T extends { id: string; mergedInto: string | null }>(rows: T[], row: T, isSame: (x: T) => boolean): string {
    const found = rows.find(x => x.id === row.id) ?? rows.find(isSame);
    if (!found) rows.push(structuredClone(row));
    return resolve(found?.id ?? row.id, rows);
  }

  const fake: FakeRemote = {
    offline: false,
    failAfterSave(times) { repliesToLose = times; },
    expireSession() { user = null; },

    async userId() { return user; },
    async requestCode() { net(); },
    async verifyCode(email, code) {
      net();
      if (code !== '123456') throw new Error('wrong code');
      return user = email;
    },
    async signOut() { user = null; },
    async catalog() {
      net();
      const prices = allPrices().filter(p => !isHidden(p.lineId));
      return structuredClone({ ...db, prices, photos: publicPhotos() });
    },
    async myLists(ids) {
      const owner = me();
      return structuredClone([...lists.values()].filter(x => x.owner === owner && (!ids || ids.includes(x.list.id)))
        .map(({ list: l }) => ({ ...l, dirty: false, lines: l.lines.map(current) })));
    },
    async saveList(l) {
      const owner = me();
      const old = lists.get(l.id);
      if (old && old.owner !== owner) throw new Error('not your list');
      if (old && (l.updatedAt < old.list.updatedAt || (old.list.finished && !l.finished))) return { held: 0, ignored: true };
      const taken = new Set([...lists.values()].filter(x => x.list.id !== l.id).flatMap(x => x.list.lines.map(y => y.id)));
      if (l.lines.some(x => taken.has(x.id))) throw new Error('a line belongs to another list');
      lists.set(l.id, { owner, list: structuredClone(l) });
      if (repliesToLose > 0) {
        repliesToLose--;
        throw new Offline('reply lost');
      }
      return { held: 0 };
    },
    async deleteList(id) {
      const owner = me();
      if (lists.get(id)?.owner === owner) lists.delete(id);
      if (stores.get(owner)?.id === id) stores.delete(owner);
    },
    async addItem(i) {
      me();
      return add(db.items, i, x => shareAName(x.names, i.names) || shareAName(x.aliases, i.names));
    },
    async addKind(k) {
      me();
      const itemId = resolve(k.itemId, db.items);
      return add(db.kinds, { ...k, itemId }, x => x.itemId === itemId && shareAName(x.names, k.names));
    },
    async addPlace(p) {
      me();
      return add(db.places, p, x => x.type === p.type && same(x.label, p.label) && same(x.section ?? '', p.section ?? ''));
    },
    async addNames(type, id, names) {
      me();
      const now = resolve(id, tables[type]);
      const row = tables[type].find(x => x.id === now);
      if (!row || row.hidden || !Object.keys(names).some(l => !row.names[l as Lang])) return;
      row.names = { ...names, ...row.names };
      reviewed.delete(now);
    },
    async reportPrice(lineId) { reports.set(lineId, new Set(reports.get(lineId)).add(me())); },
    async deleteAccount() {
      const owner = me();
      for (const [id, x] of lists) {
        if (x.owner !== owner) continue;
        if (x.list.finished && x.list.shared) x.owner = null;
        else lists.delete(id);
      }
      stores.delete(owner);
      user = null;
    },
    async myStore() {
      const store = stores.get(me());
      return store ? structuredClone(inStore(store)) : null;
    },
    async openStore(placeId) {
      const owner = me();
      if ([...stores].some(([who, s]) => who !== owner && s.approved && inStore(s).placeId === resolve(placeId, db.places))) throw new Error('this place already has a store');
      if (!stores.has(owner)) stores.set(owner, { id: crypto.randomUUID(), placeId, approved: false, prices: [], photo: null, waitingPhoto: null });
    },
    async saveStorePrice({ lineId, ...p }) {
      const store = myStore();
      const isSame = (x: Price) => x.itemId === p.itemId && x.kindId === p.kindId && x.amount === p.amount && x.unit === p.unit && x.paid === p.paid;
      const isReplaced = (x: Price) => x.lineId === lineId || (x.itemId === p.itemId && x.kindId === p.kindId && unitType(x.unit) === unitType(p.unit));
      const id = store.prices.find(isSame)?.lineId ?? crypto.randomUUID();
      store.prices = [...store.prices.filter(x => !isSame(x) && !isReplaced(x)), { ...p, lineId: id, placeId: store.placeId, date: today(), byStore: true }];
    },
    async removeStorePrice(lineId) {
      const store = myStore();
      store.prices = store.prices.filter(p => p.lineId !== lineId);
    },
    async confirmStorePrices() {
      const store = myStore();
      store.prices = store.prices.map(p => ({ ...p, date: today() }));
    },
    async storePhoto(id) {
      net();
      const mayRead = publicPhotos().some(p => p.id === id) || [...stores].some(([who, s]) => holds(s, id) && (user === who || user === OWNER));
      return mayRead ? pictures.get(id)! : null;
    },
    async saveStorePhoto(jpeg) {
      const store = myStore();
      store.waitingPhoto = { id: crypto.randomUUID(), date: today() };
      pictures.set(store.waitingPhoto.id, jpeg);
    },
    async removeStorePhoto() { Object.assign(myStore(), { photo: null, waitingPhoto: null }); },
    // Goes by the date bought, not the day it was first shared.
    async myPoints() {
      const mine = me();
      const count = (from: string) => {
        const earned = new Map<string, Set<string>>();
        for (const { owner, list: l } of lists.values()) {
          if (!owner || !l.finished || !l.shared || l.date < from) continue;
          for (const { id, itemId, kindId, placeId, unit, bought, paid } of l.lines) {
            if (!bought || !paid || !placeId || isHidden(id)) continue;
            earned.set(owner, (earned.get(owner) ?? new Set()).add([itemId, kindId, placeId, unitType(unit), l.date].join()));
          }
        }
        return new Map([...earned].map(([who, x]) => [who, x.size]));
      };
      const thisMonth = count(`${today().slice(0, 7)}-01`);
      const month = thisMonth.get(mine) ?? 0;
      return { total: count('').get(mine) ?? 0, month, place: 1 + [...thisMonth.values()].filter(n => n > month).length, of: thisMonth.size };
    },
    async isOwner() {
      net();
      return user === OWNER;
    },
    async ownerQueue() {
      me();
      const isNew = (x: { id: string }) => !reviewed.has(x.id);
      return structuredClone({
        items: db.items.filter(isNew), kinds: db.kinds.filter(isNew), places: db.places.filter(isNew),
        prices: allPrices().filter(p => reportCount(p.lineId) && !hiddenPrices.has(p.lineId)).map(p => ({ ...p, reports: reportCount(p.lineId) })),
        stores: [...stores.values()].map(inStore).map(({ prices: _, ...s }) => s).sort((a, b) => Number(a.approved) - Number(b.approved)),
      });
    },
    async ownerRename(type, id, names) {
      me();
      const row = find(type, id);
      if ('label' in row) row.label = names.en || names.fil || names.ceb || row.label;
      else row.names = names;
      reviewed.add(id);
    },
    async ownerMerge(type, from, into) {
      me();
      find(type, into);
      find(type, from).mergedInto = into;
      reviewed.add(from);
      if (type === 'item') db.kinds.filter(k => k.itemId === from).forEach(k => { k.itemId = into; });
    },
    async ownerSetHidden(type, id, hidden) {
      me();
      if (type === 'price') { hiddenPrices.set(id, hidden); return; }
      find(type, id).hidden = hidden;
      reviewed.add(id);
    },
    async ownerSetPhoto(id, approved) {
      me();
      if (approved) return approvePhoto(id);
      const store = [...stores.values()].find(s => holds(s, id));
      if (!store) throw new Error(PHOTO_CHANGED);
      store[store.photo?.id === id ? 'photo' : 'waitingPhoto'] = null;
    },
    async ownerSetStore(id, approved, photoId = null) {
      me();
      const [owner, store] = [...stores].find(([, s]) => s.id === id) ?? [];
      if (!owner || !store) throw new Error('not found');
      if (!approved) { stores.delete(owner); return; }
      if ((store.waitingPhoto?.id ?? null) !== photoId) throw new Error(PHOTO_CHANGED);
      if (photoId) approvePhoto(photoId);
      store.approved = true;
    },
  };
  return fake;
}
