import { expect, test } from 'vitest';
import { metres } from '../../src/core/geo';
import { applyTrip, expectedCosts, planTrips } from '../../src/core/trips';
import type { Catalog, LatLng, Line, Place, Price, ShoppingList } from '../../src/types';
import { addDays, item, kind, line, list, price, shop, stall, T } from '../make';

interface Errand { list: ShoppingList; prices: Price[]; catalog: Catalog }
const M = { lat: 10.3, lng: 123.9 };
const north = (degrees: number) => ({ lat: M.lat + degrees, lng: M.lng });

const errand = (): Errand => ({
  list: list({ lines: [
    line({ id: 'belly', itemId: 'belly' }), line({ id: 'rice', itemId: 'rice', wanted: 5 }),
    line({ id: 'eggs', itemId: 'eggs', wanted: 12, unit: 'piece' }), line({ id: 'soap', itemId: 'soap', unit: 'piece' }),
  ] }),
  catalog: {
    market: { ...M, name: 'Market', sections: [] }, kinds: [],
    items: ['belly', 'rice', 'eggs', 'soap', 'salt', 'fish'].map(id => item({ id })),
    places: [stall({ id: 's1' }), stall({ id: 's2' }), shop({ id: 'A', ...north(0.0027) }), shop({ id: 'B', ...north(-0.0027) })],
  prices: [] },
  prices: [
    price({ itemId: 'belly', placeId: 's1', paid: 36500 }), price({ itemId: 'rice', placeId: 's2', amount: 5, paid: 26000 }),
    price({ itemId: 'eggs', placeId: 's2', amount: 1, unit: 'dozen', paid: 9600 }), price({ itemId: 'soap', placeId: 's1', unit: 'piece', paid: 4500 }),
    price({ itemId: 'rice', placeId: 'A', amount: 5, paid: 24000 }), price({ itemId: 'soap', placeId: 'A', unit: 'piece', paid: 3800 }),
    price({ itemId: 'eggs', placeId: 'B', amount: 12, unit: 'piece', paid: 8400 }),
  ],
});
const plan = (e: Errand, from: LatLng | null = null) => planTrips(e.list.lines, e.prices, e.catalog, T, from);

const withLine = (e: Errand, l: Line): Errand => ({ ...e, list: { ...e.list, lines: [...e.list.lines, l] } });
const withPlaces = (e: Errand, ...places: Place[]): Errand => ({ ...e, catalog: { ...e.catalog, places: [...e.catalog.places, ...places] } });
const withPrices = (e: Errand, ...prices: Price[]): Errand => ({ ...e, prices: [...e.prices, ...prices] });
const isAt = (p: Price, stop: string) => (p.placeId.startsWith('s') ? 'market' : p.placeId) === stop;
const without = (e: Errand, stop: string, itemId?: string): Errand =>
  ({ ...e, prices: e.prices.filter(p => !(isAt(p, stop) && (!itemId || p.itemId === itemId))) });
const expire = (e: Errand, itemId: string): Errand =>
  ({ ...e, prices: e.prices.map(p => p.itemId === itemId ? { ...p, date: addDays(T, -8) } : p) });
const emptyPrices = (): Errand => ({ ...errand(), prices: [] });
const marketCheapestForAll = (): Errand => { const e = errand(); return { ...e, prices: e.prices.map(p => isAt(p, 'market') ? p : { ...p, paid: 99900 }) }; };
const atA = (placeId: string) => errand().prices.filter(p => p.placeId === 'A').map(p => ({ ...p, placeId }));
const twinShops = ({ far, near }: { far: string; near: string }): Errand =>
  withPrices(withPlaces(without(without(errand(), 'A'), 'B'), shop({ id: far, ...north(0.01) }), shop({ id: near, ...north(0.001) })), ...atA(far), ...atA(near));
const tiedSalt = (): Errand => withPrices(
  withPlaces(withLine(errand(), line({ id: 'salt', itemId: 'salt' })), shop({ id: '0', ...north(0.005) })),
  ...([['s1', 1200], ['0', 1000], ['B', 1000]] as const).map(([placeId, paid]) => price({ itemId: 'salt', placeId, paid })));

const planFor = (l: Line, prices: Price[]) => planTrips([l], prices, {
  ...errand().catalog, items: [item({ id: 'pork' }), item({ id: 'item' })],
  kinds: ['belly', 'ribs'].map(id => kind({ id, itemId: 'pork' })), places: [stall({ id: 'place' })],
}, T, null);
const ribs300Belly365 = () => [price({ itemId: 'pork', kindId: 'ribs', paid: 30000 }), price({ itemId: 'pork', kindId: 'belly', paid: 36500 })];

test('matches the design example', () => {
  const { trips } = plan(errand());
  expect(trips.map(t => [t.size, t.total, t.saves])).toEqual([['one', 76600, null], ['two', 73900, 2700], ['cheapest', 72700, 3900]]);
  expect(trips[1].metres).toBeGreaterThan(295); expect(trips[1].metres).toBeLessThan(305);
});
test('several stalls in the market are one stop', () => expect(plan(errand()).trips[0].stops).toHaveLength(1));
test('no price is listed, not guessed', () => {
  const p = plan(withLine(errand(), line({ id: 'fish', itemId: 'fish' })));
  expect(p.noPrice).toEqual(['fish']); expect(p.trips[0].total).toBe(76600); expect(p.trips[0].missing).toEqual([]);
});
test('an expired price is not used', () => expect(plan(expire(errand(), 'belly')).noPrice).toEqual(['belly']));
test('finding more items shows no saving and names what is missing', () => {
  const [one, two] = plan(without(errand(), 'market', 'soap')).trips; // market finds 3, Shop A finds 2
  expect(one.missing).toEqual(['soap']); expect(two.missing).toEqual([]); expect(two.saves).toBeNull();
});
test('two stops is hidden when it saves nothing', () => expect(plan(marketCheapestForAll()).trips.map(t => t.size)).toEqual(['one']));
test('equal pairs: the closer one wins', () => { // ids chosen so that sorting by id would pick "far"
  expect(plan(twinShops({ far: 'a', near: 'b' })).trips[1].stops.map(s => s.stopId)).toContain('b');
});
test('cheapest joins a stop already in use when prices tie', () => { // salt: market 12, Shop B 10, new Shop "0" also 10
  const last = plan(tiedSalt()).trips.at(-1)!;
  expect([last.size, last.total, last.stops.length]).toEqual(['cheapest', 73700, 3]);
});
test('cheapest is hidden when it repeats two stops', () => expect(plan(without(errand(), 'B', 'eggs')).trips.map(t => t.size)).toEqual(['one', 'two']));
test('belly never settles for ribs, any pork does', () => {
  expect(planFor(line({ itemId: 'pork', kindId: 'belly' }), ribs300Belly365()).trips[0].total).toBe(36500);
  expect(planFor(line({ itemId: 'pork', kindId: null }), ribs300Belly365()).trips[0].total).toBe(30000);
});
test('kilos are never planned from bundle prices', () =>
  expect(planFor(line({ itemId: 'item', unit: 'kg' }), [price({ unit: 'bundle' })]).noPrice).toHaveLength(1));
test('nothing priced gives no trips', () => expect(plan(emptyPrices()).trips).toEqual([]));
test('starting a trip fills in the stalls, in stop order', () => {
  const e = errand(); const l = applyTrip(e.list, plan(e).trips[1]);
  expect(l.lines.every(x => x.placeId)).toBe(true); expect(l.lines.map(x => x.id)).toEqual(['belly', 'eggs', 'rice', 'soap']);
});

test('unpriced lines go last; a line already bought keeps its place', () => {
  const e = errand();
  const lines = [line({ id: 'fish', itemId: 'fish' }), { ...e.list.lines[0], placeId: 'else', paid: 100, bought: 1, ticked: true }, ...e.list.lines.slice(1)];
  const l = applyTrip({ ...e.list, lines }, planTrips(lines, e.prices, e.catalog, T, null).trips[0]);
  expect(l.lines.map(x => [x.id, x.placeId])).toEqual([['belly', 'else'], ['soap', 's1'], ['rice', 's2'], ['eggs', 's2'], ['fish', null]]);
});
test('a line the chosen trip does not have loses the place from an earlier trip', () => {
  const e = errand();
  const lines = [line({ id: 'fish', itemId: 'fish', placeId: 'old' }), line({ id: 'salt', itemId: 'salt', placeId: 'old', paid: 100 }), ...e.list.lines];
  const l = applyTrip({ ...e.list, lines }, plan(e).trips[0]);
  expect(l.lines.filter(x => ['fish', 'salt'].includes(x.id)).map(x => x.placeId)).toEqual([null, 'old']);
});
test('a hidden place is ignored, also when reached through a merge', () => {
  const e = withPlaces(errand(), shop({ id: 'gone', hidden: true }), shop({ id: 'old', mergedInto: 'gone' }));
  const cheap = ['gone', 'old'].map(placeId => price({ itemId: 'belly', placeId, paid: 100 }));
  expect(plan(withPrices(e, ...cheap))).toEqual(plan(e));
});
test('merged items, kinds and places are followed, on the list and in prices', () => {
  const c: Catalog = { ...errand().catalog,
    items: [item({ id: 'pork' }), item({ id: 'baboy', mergedInto: 'pork' })],
    kinds: [kind({ id: 'belly' }), kind({ id: 'liempo', mergedInto: 'belly' })],
    places: [stall({ id: 'new' }), stall({ id: 'old', mergedInto: 'new' })] };
  const go = (l: Partial<Line>, p: Partial<Price>) => planTrips([line(l)], [price({ placeId: 'old', ...p })], c, T, null).trips[0]?.stops[0].lines[0].price.placeId;
  expect(go({ itemId: 'baboy', kindId: 'liempo' }, { itemId: 'pork', kindId: 'belly' })).toBe('new');
  expect(go({ itemId: 'pork', kindId: 'belly' }, { itemId: 'baboy', kindId: 'liempo' })).toBe('new');
});
test('equal prices at one stop: newest date, then place id', () => {
  const pick = (...p: Partial<Price>[]) => planTrips([line({ itemId: 'belly' })], p.map(x => price({ itemId: 'belly', ...x })), errand().catalog, T, null).trips[0].stops[0].lines[0].price.placeId;
  expect(pick({ placeId: 's1', date: addDays(T, -1) }, { placeId: 's2' })).toBe('s2');
  expect(pick({ placeId: 's2' }, { placeId: 's1' })).toBe('s1');
});
test('equal single stops: nearest to the shopper, then id', () => {
  const e = errand(); e.list.lines = [e.list.lines[0]];
  e.prices = ['A', 'B'].map(placeId => price({ itemId: 'belly', placeId }));
  const first = (from: LatLng | null) => plan(e, from).trips[0];
  expect(first(north(-0.0027)).stops[0].stopId).toBe('B'); expect(first(north(-0.0027)).metres).toBe(0);
  expect(first(null).stops[0].stopId).toBe('A'); expect(first(null).metres).toBeNull();
});
test('tied lines share the stop that serves most of them', () => {
  const e = errand(); e.list.lines = e.list.lines.slice(0, 3);
  const at = { belly: ['A', 'C', 's1'], rice: ['B', 'C'], eggs: ['B', 'C'] };
  e.prices = Object.entries(at).flatMap(([itemId, ids]) => ids.map(placeId => price({ itemId, placeId, unit: itemId === 'eggs' ? 'piece' : 'kg' })));
  const { trips } = plan(withPlaces(e, shop({ id: 'C' })));
  expect(trips.map(t => [t.size, t.stops[0].stopId])).toEqual([['one', 'C']]);
});
test.each([4, 8])('%i stops are visited along the street, starting from the shopper', n => {
  const ids = [3, 1, 7, 0, 5, 2, 6, 4].filter(i => i < n).map(String);
  const e: Errand = { ...errand(),
    list: list({ lines: ids.map(id => line({ id, itemId: id })) }), prices: ids.map(id => price({ itemId: id, placeId: id })),
    catalog: { ...errand().catalog, items: ids.map(id => item({ id })), places: ids.map(id => shop({ id, ...north(Number(id) / 1000) })) } };
  const trip = plan(e, north(-0.001)).trips.at(-1)!;
  expect(trip.size).toBe('cheapest'); expect(trip.stops.map(s => s.stopId)).toEqual([...ids].sort());
  expect(trip.metres).toBeCloseTo(metres(north(-0.001), north((n - 1) / 1000)));
});
test('a sack price counts only for someone who wants a sack', () => {
  const sack = price({ amount: 25, paid: 125000 });
  const want = (wanted: number, ...prices: Price[]) => planFor(line({ itemId: 'item', wanted }), prices);
  expect(want(1, sack, price({ paid: 5500 })).trips[0].total).toBe(5500);
  expect(want(1, sack)).toMatchObject({ trips: [], noPrice: [expect.any(String)] });
  expect(want(25, sack).trips[0].total).toBe(125000);
  expect(want(1, price({ amount: 5, paid: 25000 })).trips[0].total).toBe(5000); // an ordinary amount, sold by weight
});
test('a price far below the usual one is taken for a mistake', () => {
  const honest = [36000, 37000, 35500].map(paid => price({ paid, kindId: 'belly', itemId: 'pork' }));
  const typo = price({ paid: 3600, kindId: 'belly', itemId: 'pork' });
  const total = (...prices: Price[]) => planFor(line({ itemId: 'pork' }), prices).trips[0].total;
  expect(total(...honest, typo)).toBe(35500);
  expect(total(honest[0], typo)).toBe(3600); // too few to say what is usual
  expect(total(...honest, price({ paid: 12000, kindId: 'ribs', itemId: 'pork' }))).toBe(12000); // another kind may well be cheap
});
/** Rice for ₱260 at the market, and for less at a shop this many degrees north. */
const riceAt = (degrees: number, less: number): Errand => {
  const e = withPlaces(without(without(errand(), 'A'), 'B'), shop({ id: 'C', ...north(degrees) }));
  return withPrices(e, price({ itemId: 'rice', placeId: 'C', amount: 5, paid: 26000 - less }));
};
const FAR = 0.01, NEAR = 0.001; // about 1.1 km and 110 m
const savings = (e: Errand) => plan(e).trips.map(t => [t.size, t.saves]);
test('a second stop too far to walk must save more than the ride', () => {
  expect(savings(riceAt(FAR, 2000))).toEqual([['one', null]]);
  expect(savings(riceAt(FAR, 2100))).toEqual([['one', null], ['two', 2100]]);
  expect(savings(riceAt(NEAR, 500))).toEqual([['one', null], ['two', 500]]);
});
test('a far stop is still offered when it has something the first does not', () =>
  expect(plan(without(riceAt(FAR, 500), 'market', 'rice')).trips.map(t => t.size)).toEqual(['one', 'two']));
test('cheapest leaves out a far stop that saves less than the rides, and keeps the near ones', () => {
  const third = (less: number) => withPrices(withPlaces(errand(), shop({ id: 'C', ...north(FAR) })), price({ itemId: 'belly', placeId: 'C', paid: 36500 - less }));
  expect(plan(third(700)).trips.map(t => t.total)).toEqual([76600, 73900, 72700]); // as without C
  expect(plan(third(4000)).trips.at(-1)).toMatchObject({ size: 'cheapest', total: 69900 }); // eggs at the market: ₱12 more than at B, but one ride and not two
});
test('of single stops, one the shopper can walk to wins unless a far one saves more than the ride', () => {
  const one = (less: number) => planTrips([line({ itemId: 'rice', wanted: 5 })], riceAt(FAR, less).prices, riceAt(FAR, less).catalog, T, M).trips[0].stops[0].stopId;
  expect([one(1900), one(2100)]).toEqual(['market', 'C']);
});

// The way through the market, and what to expect at each stall
const market = (): Errand => {
  const e = errand();
  const places = [stall({ id: 'v5', section: 'Vegetables', label: 'Stall 5' }), stall({ id: 'm10', label: 'Stall 10' }), stall({ id: 'm9', label: 'Stall 9' }),
    stall({ id: 'x', section: 'Moved', label: 'Stall 1' })];
  const at = { belly: 'm10', rice: 'v5', eggs: 'x', soap: 'm9', salt: 'm10' };
  return { ...e, catalog: { ...e.catalog, places, market: { ...e.catalog.market, sections: ['Meat', 'Vegetables'] } },
    list: { ...e.list, lines: Object.keys(at).map(id => line({ id, itemId: id })) },
    prices: Object.entries(at).map(([itemId, placeId]) => price({ itemId, placeId })) };
};
test('the market is walked once: by section, then stall, never back to one', () => {
  const e = market();
  const [trip] = plan(e).trips;
  expect(trip.stops[0].lines.map(l => l.price.placeId)).toEqual(['m9', 'm10', 'm10', 'v5', 'x']); // a section the market no longer names goes last
  expect(applyTrip(e.list, trip).lines.map(l => l.id)).toEqual(['soap', 'belly', 'salt', 'rice', 'eggs']);
});

const expected = (l: Partial<Line>, ...prices: Price[]) =>
  expectedCosts([line({ id: 'l', itemId: 'pork', placeId: 'place', ...l })], prices, {
    ...errand().catalog, items: [item({ id: 'pork' })], kinds: ['belly', 'ribs'].map(id => kind({ id, itemId: 'pork' })),
    places: [stall({ id: 'place' }), stall({ id: 'old', mergedInto: 'place' }), stall({ id: 'other' })],
  }, T).get('l');
test('a line should cost what its own place asks, not what is cheapest elsewhere', () => {
  const here = price({ itemId: 'pork', paid: 36000 });
  expect(expected({ wanted: 2 }, here, price({ itemId: 'pork', placeId: 'other', paid: 30000 }))).toMatchObject({ cost: 72000, price: { lineId: here.lineId } });
  expect(expected({ placeId: 'old' }, here)?.cost).toBe(36000);
});
test('it should cost the same as the trip said, so the kind the trip priced', () => expect(expected({}, ...ribs300Belly365())?.cost).toBe(30000));
test.each([['no place', { placeId: null }], ['another place', { placeId: 'other' }], ['another unit', { unit: 'pile' as const }]])('nothing is guessed for %s', (_, l) =>
  expect(expected(l, price({ itemId: 'pork' }))).toBeUndefined());
