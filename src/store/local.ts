import { useSyncExternalStore } from 'react';
import { detectLang } from '../i18n/detect';
import type { AppState } from '../types';

// shortcut: localStorage holds about 5 MB, move to IndexedDB if the price list outgrows it
const KEY = 'searchmy';

const fresh = (): AppState => ({
  lang: detectLang(globalThis.navigator?.languages ?? []),
  accountId: null, catalog: null, catalogAt: null,
  lists: [], newItems: [], newKinds: [], newPlaces: [], deletedListIds: [],
  askToShare: false, heldCount: 0,
});

function load(): AppState {
  try {
    return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch { // blocked storage or unreadable data
    return fresh();
  }
}

let state = load();
let failed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

globalThis.window?.addEventListener('storage', e => {
  if (e.key === KEY || e.key === null) { state = load(); notify(); }
});

export const getState = () => state;
export const saveFailed = () => failed;

export function update(fn: (s: AppState) => AppState): void {
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    failed = false;
  } catch {
    failed = true;
  }
  notify();
}

/** `pick` must return something already in the state (or a primitive), never a new object. */
export function useStore<T>(pick: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state));
}

/** Tests only. */
export function reset(): void {
  try { localStorage.removeItem(KEY); } catch { /* blocked storage */ }
  state = fresh();
  failed = false;
  notify();
}
