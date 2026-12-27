import { createClient, isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js';
import type { Catalog, Item, Kind, Lang, Names, NewName, PhotoInfo, Place, Price, ShoppingList } from '../types';

export type Named = 'item' | 'kind' | 'place';
export interface OwnerQueue { items: Item[]; kinds: Kind[]; places: Place[]; prices: (Price & { reports: number })[]; stores: Omit<Store, 'prices'>[] }
export interface Store { id: string; placeId: string; approved: boolean; prices: Price[]; photo: PhotoInfo | null; waitingPhoto: PhotoInfo | null } // waiting: for the owner
export interface StorePrice extends Pick<Price, 'itemId' | 'kindId' | 'amount' | 'unit' | 'paid'> { lineId: string | null } // lineId: the price this one replaces
export interface Points { total: number; month: number; place: number; of: number } // of: people with points this month

/** The message when the owner decides about a photo that is no longer there. */
export const PHOTO_CHANGED = 'the photo changed';

/** Pictures are base64 JPEG without the data: prefix. Calls reject with Offline when there is no signal, and with any other error when refused. */
export interface Remote {
  userId(): Promise<string | null>; requestCode(email: string): Promise<void>; verifyCode(email: string, code: string): Promise<string>; signOut(): Promise<void>;
  catalog(): Promise<Catalog>; myLists(ids?: string[]): Promise<ShoppingList[]>; saveList(l: ShoppingList): Promise<{ held: number; ignored?: boolean }>; deleteList(id: string): Promise<void>;
  addItem(i: Item, lang: Lang): Promise<string>; addKind(k: Kind): Promise<string>; addPlace(p: Place): Promise<string>;
  addNames(type: NewName['type'], id: string, names: Names): Promise<void>; // only where there is none yet
  reportPrice(lineId: string): Promise<void>; deleteAccount(): Promise<void>; isOwner(): Promise<boolean>; ownerQueue(): Promise<OwnerQueue>;
  ownerRename(type: Named, id: string, names: Names): Promise<void>; ownerMerge(type: Named, from: string, into: string): Promise<void>;
  ownerSetHidden(type: Named | 'price', id: string, hidden: boolean): Promise<void>;
  /** `photoId` is the waiting photo the owner saw, approved together with the store. */
  ownerSetStore(id: string, approved: boolean, photoId?: string | null): Promise<void>; ownerSetPhoto(id: string, approved: boolean): Promise<void>; // false removes it
  /** The id of a store is a list id, so `deleteList` closes it. */
  myStore(): Promise<Store | null>; openStore(placeId: string): Promise<void>; saveStorePrice(p: StorePrice): Promise<void>;
  removeStorePrice(lineId: string): Promise<void>; confirmStorePrices(): Promise<void>; myPoints(): Promise<Points>;
  storePhoto(id: string): Promise<string | null>; // null when it is gone or not for this person
  saveStorePhoto(jpeg: string): Promise<void>; // replaces the waiting one
  removeStorePhoto(): Promise<void>; // the public and the waiting one
}

export class Offline extends Error {}

const GIVE_UP_MS = 60_000; // a stuck request would hold up every later sync

export function supabaseRemote(url: string, key: string): Remote {
  const db = createClient(url, key, {
    auth: { detectSessionInUrl: false }, // the part after # is the app's own page name
    global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout?.(GIVE_UP_MS) }) },
  });

  const check = (error: AuthError | null) => {
    if (error) throw isAuthRetryableFetchError(error) ? new Offline(error.message) : error;
  };
  async function call<T = void>(name: string, args?: object): Promise<T> {
    const { data, error, status } = await db.rpc(name, args);
    if (error) throw status === 0 ? new Offline(error.message) : error;
    return data as T;
  }

  return {
    async userId() {
      const { data, error } = await db.auth.getSession();
      if (isAuthRetryableFetchError(error)) check(error); // any other error means the session is over
      return data.session?.user.id ?? null;
    },
    async requestCode(email) { check((await db.auth.signInWithOtp({ email })).error); },
    async verifyCode(email, token) {
      const { data, error } = await db.auth.verifyOtp({ email, token, type: 'email' });
      check(error);
      return data.user!.id;
    },
    // 'local' signs this phone out even when the server cannot be told, so its error does not matter.
    async signOut() { await db.auth.signOut({ scope: 'local' }); },
    catalog: () => call('catalog'),
    myLists: ids => call('my_lists', { p_ids: ids ?? null }),
    saveList: p => call('save_list', { p }),
    deleteList: p_id => call('delete_list', { p_id }),
    addItem: (p, p_lang) => call('add_item', { p, p_lang }),
    addKind: p => call('add_kind', { p }),
    addPlace: p => call('add_place', { p }),
    addNames: (p_type, p_id, p_names) => call('add_names', { p_type, p_id, p_names }),
    reportPrice: p_line => call('report_price', { p_line }),
    async deleteAccount() {
      await call('delete_account');
      await db.auth.signOut({ scope: 'local' });
    },
    isOwner: () => call('is_owner'),
    ownerQueue: () => call('owner_queue'),
    ownerRename: (p_type, p_id, p_names) => call('owner_rename', { p_type, p_id, p_names }),
    ownerMerge: (p_type, p_from, p_into) => call('owner_merge', { p_type, p_from, p_into }),
    ownerSetHidden: (p_type, p_id, p_hidden) => call('owner_set_hidden', { p_type, p_id, p_hidden }),
    ownerSetStore: (p_id, p_approved, p_photo = null) => call('owner_set_store', { p_id, p_approved, p_photo }),
    ownerSetPhoto: (p_id, p_approved) => call('owner_set_photo', { p_id, p_approved }),
    myStore: () => call('my_store'),
    openStore: p_place => call('open_store', { p_place }),
    saveStorePrice: p => call('save_store_price', { p }),
    removeStorePrice: p_line => call('remove_store_price', { p_line }),
    confirmStorePrices: () => call('confirm_store_prices'),
    myPoints: () => call('my_points'),
    storePhoto: p_id => call('store_photo', { p_id }),
    saveStorePhoto: p_jpeg => call('save_store_photo', { p_jpeg }),
    removeStorePhoto: () => call('remove_store_photo'),
  };
}
