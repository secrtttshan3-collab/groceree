import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { stampAfter, today } from '../core/dates';
import { withOwn } from '../core/names';
import { knownPrices } from '../core/prices';
import { openList } from '../core/receipts';
import { detectLang } from '../i18n/detect';
import type { AppState, Catalog, Line, Price, ShoppingList } from '../types';

// shortcut: localStorage holds about 5 MB, move to IndexedDB if the price list outgrows it
const KEY = 'searchmy'; // the app's first name: a new key would lose the lists already on people's phones

const fresh = (): AppState => ({
  lang: detectLang(globalThis.navigator?.languages ?? []),
  accountId: null, catalog: null, catalogAt: null,
  lists: [], newItems: [], newKinds: [], newPlaces: [], newNames: [], deletedListIds: [],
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

const isShopping = (s: AppState) => s.lists.some(l => !l.finished && l.lines.some(x => x.ticked));

/** The day of the first tick is the day of the receipt, even when it is finished later. */
function keepShopDate(before: AppState, after: AppState): AppState {
  if (isShopping(after)) return after.shopDate ? after : { ...after, shopDate: today() };
  return after.shopDate && isShopping(before) ? { ...after, shopDate: undefined } : after;
}

export function update(fn: (s: AppState) => AppState): void {
  state = keepShopDate(state, fn(state));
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

/** Everything the shopper can pick from. Only for screens shown once there is a catalogue. */
export function useCatalog(): Catalog {
  const { catalog, newItems, newKinds, newPlaces, newNames } = useStore(s => s);
  return useMemo(() => withOwn(catalog!, { newItems, newKinds, newPlaces, newNames }), [catalog, newItems, newKinds, newPlaces, newNames]);
}

/** Shared prices plus the shopper's own. Worked out again when a receipt or the catalogue changes, and not on every key typed on the open list. */
export function useKnownPrices(): Price[] {
  const { catalog, lists, newItems, newKinds, newPlaces } = useStore(s => s);
  const last = useRef<ShoppingList[]>([]);
  const receipts = lists.filter(l => l.finished);
  if (receipts.length !== last.current.length || receipts.some((r, i) => r !== last.current[i])) last.current = receipts;
  const same = last.current;
  return useMemo(() => knownPrices({ catalog, lists: same, newItems, newKinds, newPlaces }), [catalog, same, newItems, newKinds, newPlaces]);
}

/** Which line is unfolded: the one added last, or tapped last. The others stay short, so that a long list fits on a few screens. */
export function useOpenLine(lines: Line[], first: string | null = null) {
  const [openId, setOpenId] = useState(first);
  const [seen, setSeen] = useState(() => new Set(lines.map(l => l.id)));
  const added = lines.filter(l => !seen.has(l.id)).map(l => l.id);
  if (added.length) {
    setSeen(new Set([...seen, ...added]));
    if (added.length === 1) setOpenId(added[0]); // more at once came from another phone
  }
  /** For the `details` of a line. */
  const fold = (id: string) => ({
    open: openId === id,
    onToggle: (e: { currentTarget: HTMLDetailsElement }) => { const { open } = e.currentTarget; setOpenId(now => open ? id : now === id ? null : now); },
  });
  return { openId, setOpenId, fold };
}

/** Follows an id a screen still holds from before the server gave the item, kind or place another one. */
export function useNewId(): (id: string) => string {
  const movedIds = useStore(s => s.movedIds);
  return id => movedIds?.[id] ?? id;
}

/** Changes the open list, creating it if needed, and marks it to be sent. */
export function updateOpenList(fn: (l: ShoppingList) => ShoppingList): void {
  update(s => {
    const open = openList(s);
    const list = { ...fn(open), dirty: true, updatedAt: stampAfter(open.updatedAt) };
    const isSaved = s.lists.some(l => l.id === list.id);
    return { ...s, lists: isSaved ? s.lists.map(l => l.id === list.id ? list : l) : [...s.lists, list] };
  });
}

/** Returns the new line's id. `itemId` may have been added a moment ago, so the items are read here and not taken from the screen. */
export function addLine(itemId: string, kindId: string | null, part: Partial<Line> = {}): string {
  const id = crypto.randomUUID();
  const item = withOwn(state.catalog!, state).items.find(i => i.id === itemId);
  updateOpenList(l => ({ ...l, lines: [...l.lines, {
    id, itemId, kindId, wanted: 1, unit: item?.usualUnit ?? 'kg',
    bought: null, paid: null, placeId: null, ticked: false, ...part,
  }] }));
  return id;
}

/** Puts it on the open list as bought, or ticks it there if it is still waiting for its price. Returns the line's id. */
export function addBought(itemId: string, kindId: string | null): string {
  const waiting = openList(state).lines.find(l => l.itemId === itemId && l.kindId === kindId && l.paid === null);
  if (!waiting) return addLine(itemId, kindId, { ticked: true });
  updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === waiting.id ? { ...x, ticked: true, bought: x.bought ?? x.wanted } : x) }));
  return waiting.id;
}

/** Tests only. */
export function reset(): void {
  try { localStorage.removeItem(KEY); } catch { /* blocked storage */ }
  state = fresh();
  failed = false;
  notify();
}
