import type { Item, Lang, Names } from '../types';

export const nameOf = (names: Names, lang: Lang): string => names[lang] || names.en || Object.values(names)[0] || '';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function searchItems(query: string, items: Item[]): Item[] {
  const q = plain(query);
  const rank = (i: Item) => {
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
