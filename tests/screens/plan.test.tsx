// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { en } from '../../src/i18n/en';
import { fil } from '../../src/i18n/fil';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { sync } from '../../src/store/sync';
import type { Catalog, Lang, Line, Price } from '../../src/types';
import { addDays, item, kind, line, list, price, shop, stall } from '../make';

const M = { lat: 10.3, lng: 123.9 };
const DAY = today();

const design = (): Catalog => ({
  market: { ...M, name: 'Public market', sections: ['Meat', 'Dry goods'] },
  items: [
    item({ id: 'pork', names: { en: 'Pork', fil: 'Baboy', ceb: 'Baboy' } }),
    item({ id: 'rice', names: { en: 'Rice', fil: 'Bigas', ceb: 'Bugas' }, type: 'packaged' }),
    item({ id: 'eggs', names: { en: 'Eggs' }, usualUnit: 'piece' }), item({ id: 'soap', names: { en: 'Soap' }, usualUnit: 'piece' }),
    item({ id: 'fish', names: { en: 'Fish' } }), item({ id: 'beans', names: { en: 'Beans' }, usualUnit: 'bundle' }),
  ],
  kinds: [
    kind({ id: 'belly', itemId: 'pork', names: { en: 'Belly', fil: 'Liempo', ceb: 'Liempo' } }),
    kind({ id: 'brown', itemId: 'rice', names: { en: 'Brown rice', fil: 'Pulang bigas' } }),
  ],
  places: [
    stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22', section: 'Dry goods' }),
    shop({ id: 'A', lat: 10.3027 }), shop({ id: 'B', label: 'Shop B', lat: 10.2973 }),
  ],
  prices: ([
    { itemId: 'pork', kindId: 'belly', placeId: 's1', paid: 36500 }, { itemId: 'rice', placeId: 's2', amount: 5, paid: 26000 },
    { itemId: 'eggs', placeId: 's2', unit: 'dozen', paid: 9600 }, { itemId: 'soap', placeId: 's1', unit: 'piece', paid: 4500 },
    { itemId: 'rice', placeId: 'A', amount: 5, paid: 24000, date: addDays(DAY, -1) }, { itemId: 'soap', placeId: 'A', unit: 'piece', paid: 3800 },
    { itemId: 'eggs', placeId: 'B', amount: 12, unit: 'piece', paid: 8400 },
  ] as Partial<Price>[]).map(p => price({ date: DAY, ...p })),
});
const errand = () => [
  line({ id: 'l1', itemId: 'pork', kindId: 'belly' }), line({ id: 'l2', itemId: 'rice', wanted: 5 }),
  line({ id: 'l3', itemId: 'eggs', wanted: 12, unit: 'piece' }), line({ id: 'l4', itemId: 'soap', unit: 'piece' }),
];

async function open({ lang = 'fil', page = 'list', lines = [], catalog = design() }: { lang?: Lang; page?: string; lines?: Line[]; catalog?: Catalog } = {}) {
  const remote = fakeRemote(catalog);
  await sync(remote);
  update(s => ({ ...s, lang, lists: lines.length ? [list({ id: 'open', shared: false, lines })] : [] }));
  location.hash = page;
  render(<App remote={remote} />);
  return userEvent.setup();
}
const trip = (name: string) => screen.getByRole('heading', { name, level: 2 }).closest('details')!;
const openLines = () => getState().lists.find(l => !l.finished)!.lines;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); reset(); location.hash = ''; Reflect.deleteProperty(navigator, 'geolocation'); });

test('type "bugas", add rice, set 5 kg', async () => {
  const user = await open();
  await user.type(screen.getByRole('searchbox'), 'bugas');
  await user.click(screen.getByRole('button', { name: 'Bigas' }));
  const row = within(screen.getByRole('group', { name: 'Bigas' }));
  const amount = row.getByRole('textbox') as HTMLInputElement;
  await user.clear(amount);
  await user.type(amount, '5');
  const [unit, which] = row.getAllByRole('combobox') as HTMLSelectElement[];
  expect([amount.value, unit.value, which.selectedOptions[0].text]).toEqual(['5', 'kg', 'Kahit anong klase o tatak']);
  expect(openLines()).toMatchObject([{ itemId: 'rice', kindId: null, wanted: 5, unit: 'kg' }]);
  expect(getState().lists[0].dirty).toBe(true);
});

test('an unclear amount says so and keeps the last good one', async () => {
  const user = await open({ lang: 'en', lines: errand() });
  const amount = within(screen.getByRole('group', { name: 'Rice' })).getByRole('textbox');
  await user.clear(amount);
  await user.type(amount, '1,5');
  expect(screen.queryByRole('alert')).toBeNull(); // not while still typing
  await user.tab();
  expect(screen.getByRole('alert').textContent).toContain('0.5');
  expect(openLines()[1].wanted).toBe(1); // the "1" typed first was clear
});

test('a kind is found by its own name, alone or after the item', async () => {
  const user = await open();
  const box = screen.getByRole('searchbox');
  await user.type(box, 'liempo');
  expect(screen.getByRole('button', { name: 'Baboy, Liempo' })).toBeTruthy();
  await user.clear(box);
  await user.type(box, 'pork belly');
  await user.click(screen.getByRole('button', { name: 'Baboy, Liempo' }));
  expect(openLines()).toMatchObject([{ itemId: 'pork', kindId: 'belly' }]);
});

test('a new item shows similar ones before it can be added', async () => {
  const user = await open();
  await user.type(screen.getByRole('searchbox'), 'Bigass');
  const similar = screen.getByRole('button', { name: 'Bigas' });
  const add = screen.getByRole('button', { name: 'Sariwang pagkain' });
  expect(similar.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.click(add);
  expect(getState().newItems).toMatchObject([{ names: { fil: 'Bigass' }, type: 'fresh', usualUnit: 'kg' }]);
  expect(screen.getByRole('group', { name: 'Bigass' })).toBeTruthy();
});

test('an item that already exists cannot be added again', async () => {
  const user = await open({ lang: 'en' });
  await user.type(screen.getByRole('searchbox'), ' BIGAS ');
  expect(screen.getByRole('button', { name: 'Rice' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Fresh food' })).toBeNull();
});

test('a brand is added to the food it is a brand of, under one name in every language', async () => {
  const user = await open();
  await user.type(screen.getByRole('searchbox'), 'Ganador');
  await user.click(screen.getByRole('button', { name: fil.isBrand }));
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Tatak ng ano ang “Ganador”?' }));
  expect(screen.queryByRole('button', { name: 'Baboy' })).toBeNull(); // packaged goods only, until something is typed
  await user.click(screen.getByRole('button', { name: 'Bigas' }));
  expect(getState().newItems).toEqual([]);
  expect(getState().newKinds).toMatchObject([{ itemId: 'rice', names: { en: 'Ganador', fil: 'Ganador', ceb: 'Ganador' } }]);
  expect(openLines()).toMatchObject([{ itemId: 'rice', kindId: getState().newKinds[0].id, unit: 'kg' }]);
  expect(screen.getByText('Naidagdag sa listahan: Bigas, Ganador')).toBeTruthy();
  const row = within(screen.getByRole('group', { name: 'Bigas' }));
  expect((row.getByRole('combobox', { name: 'Klase o tatak' }) as HTMLSelectElement).selectedOptions[0].text).toBe('Ganador');
  expect(row.queryByRole('button', { name: /Magdagdag ng salin/ })).toBeNull();
});

test('"Ganador rice" is saved as Ganador, then found by either name', async () => {
  const user = await open({ lang: 'en' });
  const box = () => screen.getByRole('searchbox');
  await user.type(box(), 'Ganador rice');
  await user.click(screen.getByRole('button', { name: en.isBrand }));
  await user.click(screen.getByRole('button', { name: 'Rice' }));
  expect(getState().newKinds).toMatchObject([{ names: { en: 'Ganador' } }]);
  for (const name of ['ganador', 'ganador rice', 'rice ganador']) {
    await user.clear(box());
    await user.type(box(), name);
    expect(screen.getByRole('button', { name: 'Rice, Ganador' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Packaged goods' })).toBeNull();
  }
});

test('a brand can be added to a second food, fresh ones too, and a similar brand is shown first', async () => {
  const user = await open({ lang: 'en' });
  const box = () => screen.getByRole('searchbox');
  const addBrand = async (name: string, search: string, food: string) => {
    await user.type(box(), name);
    await user.click(screen.getByRole('button', { name: en.isBrand }));
    await user.type(box(), search);
    await user.click(screen.getByRole('button', { name: food }));
  };
  await addBrand('Monterey', 'pork', 'Pork');
  await addBrand('Monterey', 'fish', 'Fish');
  expect(getState().newKinds.map(k => [k.itemId, k.names.en])).toEqual([['pork', 'Monterey'], ['fish', 'Monterey']]);
  await addBrand('Monterrey', 'pork', 'Pork');
  expect(screen.getByRole('button', { name: 'Pork, Monterey' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Add “Monterrey” as a new brand of Pork' }));
  expect(getState().newKinds[2].names).toEqual({ en: 'Monterrey', fil: 'Monterrey', ceb: 'Monterrey' });
});

test('a kind keeps the food at the end of its name', async () => {
  const user = await open({ lang: 'en' });
  await user.type(screen.getByRole('searchbox'), 'Smoked pork');
  await user.click(screen.getByRole('button', { name: en.isKind }));
  await user.click(screen.getByRole('button', { name: 'Pork' }));
  expect(getState().newKinds).toMatchObject([{ names: { en: 'Smoked pork' } }]);
});

test('changing the kind and removing a line are saved', async () => {
  const user = await open({ lang: 'en', lines: errand() });
  await user.selectOptions(within(screen.getByRole('group', { name: 'Rice' })).getByRole('combobox', { name: 'Kind or brand' }), 'Brown rice');
  await user.click(within(screen.getByRole('group', { name: 'Soap' })).getByRole('button', { name: 'Remove' }));
  expect(openLines().map(l => [l.id, l.kindId])).toEqual([['l1', 'belly'], ['l2', 'brown'], ['l3', null]]);
});

test('changing the kind or unit forgets the planned place, unless already bought', async () => {
  const lines = errand().map((l, i) => ({ ...l, placeId: 's1', ticked: i === 3 }));
  const user = await open({ lang: 'en', lines });
  const pick = (item: string, field: string, value: string) =>
    user.selectOptions(within(screen.getByRole('group', { name: item })).getByRole('combobox', { name: field }), value);
  await pick('Rice', 'Kind or brand', 'Brown rice');
  await pick('Eggs', 'Unit', 'dozen');
  await pick('Soap', 'Unit', 'dozen');
  expect(openLines().map(l => l.placeId)).toEqual(['s1', null, null, 's1']);
});

test('shows the design trips with savings', async () => {
  await open({ lang: 'en', page: 'trips', lines: errand() });
  expect(trip('One stop').textContent).toContain('₱766');
  expect(trip('One stop').textContent).not.toContain('saves');
  const two = trip('Two stops').querySelector('summary')!.textContent;
  for (const words of ['₱739', 'saves ₱27', 'about 300 m', 'Public market + Shop A']) expect(two).toContain(words);
  expect(trip('Cheapest').textContent).toContain('saves ₱39');
});

test('a trip names the stall, the size and the age of each price', async () => {
  await open({ lang: 'en', page: 'trips', lines: errand() });
  const [market, shopA] = within(trip('Two stops')).getAllByRole('listitem', { hidden: true }).filter(li => li.querySelector('h3'));
  expect(market.textContent).toContain('Meat, Stall 9');
  expect(market.textContent).toContain('bought today');
  expect(shopA.textContent).toContain('₱240 for 5 kg');
  expect(shopA.textContent).toContain('bought yesterday');
});

test('bundle prices say that sizes vary', async () => {
  const catalog = design();
  catalog.prices.push(price({ itemId: 'beans', placeId: 's1', unit: 'bundle', paid: 2500, date: DAY }));
  await open({ lang: 'en', page: 'trips', catalog, lines: [line({ itemId: 'beans', unit: 'bundle', wanted: 2 })] });
  expect(trip('One stop').textContent).toContain('2 bundles');
  expect(trip('One stop').textContent).toContain('₱25 for 1 bundle, sizes vary');
});

test('names missing items and items with no price yet', async () => {
  const catalog = design();
  catalog.prices = catalog.prices.filter(p => p.itemId !== 'soap' || p.placeId === 'A');
  await open({ lang: 'en', page: 'trips', catalog, lines: [...errand(), line({ itemId: 'fish' })] });
  expect(trip('One stop').textContent).toContain('No price here for the amount you need: Soap');
  expect(trip('Two stops').textContent).not.toContain('saves');
  expect(screen.getByText(/^No price yet/).textContent).toContain('Fish');
});

test('with no price for anything on the list, shopping is the next step', async () => {
  await open({ lang: 'en', page: 'trips', lines: [line({ itemId: 'fish' })] });
  expect(screen.getByText(en.firstPrices)).toBeTruthy();
  expect(screen.getByRole('link', { name: en.startShopping }).getAttribute('href')).toBe('#shop');
});

test('a trip says which kind it priced when any kind will do', async () => {
  const lines = errand().map((l, i) => i ? l : { ...l, kindId: null });
  await open({ lang: 'en', page: 'trips', lines });
  expect(trip('One stop').querySelector('summary')!.textContent).toContain('You chose any kind, so this total uses: Pork, Belly');
});

test('no such note when the kind was chosen', async () => {
  await open({ lang: 'en', page: 'trips', lines: errand() });
  expect(trip('One stop').textContent).not.toContain('any kind');
});

test('what is already bought is not planned again', async () => {
  const lines = errand().map((l, i) => i ? { ...l, ticked: true } : l);
  await open({ lang: 'en', page: 'trips', lines });
  expect(trip('One stop').textContent).toContain('₱365');
});

test('a price from an own receipt at an unsent place counts', async () => {
  const user = await open({ lang: 'en', lines: [line({ itemId: 'new' })] });
  update(s => ({ ...s, newItems: [item({ id: 'new', names: { en: 'Yam' } })], newPlaces: [shop({ id: 'mine', label: 'My shop' })],
    lists: [...s.lists, list({ finished: true, date: DAY, lines: [line({ itemId: 'new', placeId: 'mine', bought: 1, paid: 5000, ticked: true })] })] }));
  await user.click(screen.getByRole('link', { name: 'See where to buy' }));
  expect((await screen.findByRole('heading', { name: 'One stop' })).closest('details')!.textContent).toContain('My shop');
});

test('using my location changes distances and saves nothing', async () => {
  vi.spyOn(Storage.prototype, 'setItem');
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 10.12345, longitude: 123.9 } } as GeolocationPosition) } });
  const user = await open({ lang: 'en', page: 'trips', lines: errand() });
  expect(trip('One stop').textContent).not.toContain('about');
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(trip('One stop').textContent).toContain('about 19.6 km');
  expect(JSON.stringify(localStorage)).not.toContain('10.12345');
  expect(JSON.stringify(vi.mocked(localStorage.setItem).mock.calls)).not.toContain('10.12345');
  expect(JSON.stringify(getState())).not.toContain('10.12345');
});

test('a refused location explains itself', async () => {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition: (_: PositionCallback, no: PositionErrorCallback) => no({ code: 1 } as GeolocationPositionError) } });
  const user = await open({ lang: 'en', page: 'trips', lines: errand() });
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(screen.getByRole('alert').textContent).toContain('location');
});

test('a stop links to directions', async () => {
  await open({ lang: 'en', page: 'trips', lines: errand() });
  const link = within(trip('Two stops')).getByRole('link', { name: 'Directions to Shop A', hidden: true });
  expect(link.getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=10.3027,123.9');
});

test('starting a trip saves the stalls, in stop order, ready to send', async () => {
  const user = await open({ lang: 'en', page: 'trips', lines: errand() });
  await user.click(trip('Two stops').querySelector('summary')!);
  expect(trip('Two stops').open).toBe(true);
  await user.click(within(trip('Two stops')).getByRole('button', { name: 'Start shopping' }));
  const saved = JSON.parse(localStorage.getItem('searchmy')!).lists[0];
  expect(saved.lines.map((l: Line) => [l.id, l.placeId])).toEqual([['l1', 's1'], ['l3', 's2'], ['l2', 'A'], ['l4', 'A']]);
  expect(saved.dirty).toBe(true);
  expect(saved.updatedAt > '2026-12-25T00:00:00.000Z').toBe(true);
});

test('opening for the first time with no signal explains itself', async () => {
  const remote = fakeRemote(design());
  remote.offline = true;
  await sync(remote);
  update(s => ({ ...s, lang: 'en' }));
  render(<App remote={remote} />);
  expect(screen.getByText(/needs a signal/)).toBeTruthy();
  const again = screen.getByRole('button', { name: 'Try again' });
  await userEvent.click(again);
  expect((await screen.findByRole('alert')).textContent).toContain('No signal');
  remote.offline = false;
  await userEvent.click(again);
  expect(await screen.findByRole('searchbox')).toBeTruthy();
});
