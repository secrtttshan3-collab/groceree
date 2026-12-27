import type { Catalog, Item, Kind, Lang, Names, NewName, Place } from '../types';

export const nameOf = (names: Names, lang: Lang): string => names[lang] || names.en || Object.values(names)[0] || '';

export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function searchItems<T extends Pick<Item, 'names' | 'aliases' | 'hidden' | 'mergedInto'>>(query: string, items: T[]): T[] {
  const q = plain(query);
  const rank = (i: T) => {
    const texts = [...Object.values(i.names), ...i.aliases].map(plain);
    return texts.some(t => t.startsWith(q)) ? 0 : texts.some(t => t.includes(q)) ? 1 : 2;
  };
  return items.filter(i => !i.hidden && !i.mergedInto)
    .map(i => [rank(i), i] as const).filter(([r]) => r < 2)
    .sort((a, b) => a[0] - b[0]).map(([, i]) => i);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export function similar(name: string, existing: { id: string; texts: string[] }[]): string[] {
  const n = plain(name);
  if (!n) return [];
  const close = (text: string) => {
    const t = plain(text);
    return !!t && (t.includes(n) || n.includes(t) || distance(n, t) <= (Math.min(n.length, t.length) >= 7 ? 2 : 1));
  };
  return existing.filter(e => e.texts.some(close)).map(e => e.id);
}

export function resolve(id: string, all: { id: string; mergedInto: string | null }[]): string {
  const seen = new Set<string>();
  while (!seen.has(id)) {
    seen.add(id);
    const next = all.find(x => x.id === id)?.mergedInto;
    if (!next) break;
    id = next;
  }
  return id;
}

/** `resolve` for many ids: looks through the rows only once. */
export function resolver(all: { id: string; mergedInto: string | null }[]): (id: string) => string {
  const merged = all.filter(x => x.mergedInto);
  return id => merged.length ? resolve(id, merged) : id;
}

const row = <T extends { id: string; mergedInto: string | null }>(id: string, all: T[]): T | undefined => {
  const now = resolve(id, all);
  return all.find(x => x.id === now);
};

/** "Pork, Belly", or just "Pork" for any kind. */
export function itemLabel(c: { items: Item[]; kinds: Kind[] }, lang: Lang, itemId: string, kindId: string | null): string {
  return [row(itemId, c.items), kindId ? row(kindId, c.kinds) : undefined].flatMap(x => x ? [nameOf(x.names, lang)] : []).join(', ');
}

const LANGS: Lang[] = ['en', 'fil', 'ceb'];

/** Every item, and every kind of one, as something to search for. */
export function searchable(c: Pick<Catalog, 'items' | 'kinds'>) {
  const isShown = (x: { hidden: boolean; mergedInto: string | null }) => !x.hidden && !x.mergedInto;
  const items = c.items.filter(isShown);
  return [
    ...items.map(i => ({ ...i, itemId: i.id, kindId: null as string | null })),
    ...c.kinds.filter(isShown).map(k => ({ ...k, itemId: resolve(k.itemId, c.items), kindId: k.id as string | null }))
      .filter(k => items.some(i => i.id === k.itemId))
      // "pork belly" is how people ask for the belly of the pork, and "Ganador rice" for a brand of rice
      .map(k => ({ ...k, aliases: LANGS.flatMap(l => {
        const [food, kind] = [itemLabel(c, l, k.itemId, null), nameOf(k.names, l)];
        return [`${food} ${kind}`, `${kind} ${food}`];
      }) })),
  ];
}

/** "Meat, Stall 9" for a stall, the name for a shop. */
export function placeLabel(places: Place[], id: string): string {
  const p = row(id, places);
  return [p?.section, p?.label].filter(Boolean).join(', ');
}

/** The market for a stall, the name for a shop. */
export const stopLabel = (c: Catalog, placeId: string): string =>
  row(placeId, c.places)?.type === 'stall' ? c.market.name : placeLabel(c.places, placeId);

/** The shared names and places plus the shopper's own unsent ones. */
export function withOwn(c: Catalog, own: { newItems: Item[]; newKinds: Kind[]; newPlaces: Place[]; newNames: NewName[] }): Catalog {
  // Just after sending, a new row can carry the id of one already there.
  const join = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))];
  const translate = <T extends { id: string; names: Names }>(type: NewName['type'], rows: T[]) => rows.map(x =>
    own.newNames.filter(n => n.type === type && n.id === x.id).reduce((y, n) => ({ ...y, names: { ...n.names, ...y.names } }), x));
  return {
    ...c, items: translate('item', join(c.items, own.newItems)), kinds: translate('kind', join(c.kinds, own.newKinds)), places: join(c.places, own.newPlaces),
  };
}
