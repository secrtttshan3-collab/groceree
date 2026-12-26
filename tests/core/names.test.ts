import { nameOf, resolve, searchItems, similar, withOwn } from '../../src/core/names';
import { item, kind } from '../make';

const rice = item({ id: 'r', names: { en: 'Rice', fil: 'Bigas', ceb: 'Bugas' } });
const garlic = item({ id: 'g', names: { en: 'Garlic', fil: 'Bawang', ceb: 'Ahos' } });
test.each(['rice', 'BIGAS', 'bug'])('%s finds rice', q => expect(searchItems(q, [garlic, rice])[0].id).toBe('r'));
test('hidden and merged items are not suggested', () =>
  expect(searchItems('rice', [{ ...rice, hidden: true }, { ...rice, id: 'x', mergedInto: 'r' }])).toEqual([]));
test('a name starting with the query ranks above one containing it, ignoring accents', () => {
  const a = item({ id: 'a', names: { en: 'Green pina' } });
  const b = item({ id: 'b', names: { en: 'Piña' } });
  expect(searchItems('pina', [a, b]).map(i => i.id)).toEqual(['b', 'a']);
});
test('aliases are searched', () =>
  expect(searchItems('humay', [garlic, { ...rice, aliases: ['Humay'] }]).map(i => i.id)).toEqual(['r']));
test('similar catches small typos and longer versions', () => {
  const have = [{ id: 'r', texts: ['Rice', 'Bigas', 'Bugas'] }, { id: 'p', texts: ['Pork'] }];
  expect(similar('Bigass', have)).toEqual(['r']);
  expect(similar('Pork meat', have)).toEqual(['p']);
  expect(similar('Soap', have)).toEqual([]);
  expect(similar('  ', have)).toEqual([]);
});
test('two edits count only from 7 letters', () => {
  const have = [{ id: 'k', texts: ['Kalabasa'] }, { id: 'g', texts: ['Gabi'] }];
  expect(similar('Kalbasaa', have)).toEqual(['k']);
  expect(similar('Gaxx', have)).toEqual([]);
});
test('falls back when a language is missing', () => expect(nameOf({ ceb: 'Tupi' }, 'en')).toBe('Tupi'));
test('follows merges', () => expect(resolve('a', [{ id: 'a', mergedInto: 'b' }, { id: 'b', mergedInto: null }])).toBe('b'));
test('a merge loop does not hang', () =>
  expect(['a', 'b']).toContain(resolve('a', [{ id: 'a', mergedInto: 'b' }, { id: 'b', mergedInto: 'a' }])));
test('own translations fill in what is missing, and never replace a name', () => {
  const [durian, native, own] = [item({ id: 'd', names: { en: 'Durian' } }), kind({ id: 'n', itemId: 'd', names: { en: 'Native' } }), item({ id: 'o', names: { ceb: 'Paliya' } })];
  const c = withOwn({ market: { name: 'M', lat: 0, lng: 0, sections: [] }, items: [rice, durian], kinds: [native], places: [], prices: [] }, {
    newItems: [own], newKinds: [], newPlaces: [],
    newNames: [{ type: 'item', id: 'd', names: { en: 'Other', fil: 'Duryan' } }, { type: 'kind', id: 'n', names: { ceb: 'Lumad' } },
      { type: 'kind', id: 'd', names: { ceb: 'Not an item' } }, { type: 'item', id: 'o', names: { en: 'Bitter gourd' } }],
  });
  expect(c.items.map(i => i.names)).toEqual([rice.names, { en: 'Durian', fil: 'Duryan' }, { ceb: 'Paliya', en: 'Bitter gourd' }]);
  expect(c.kinds[0].names).toEqual({ en: 'Native', ceb: 'Lumad' });
});
