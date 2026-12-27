// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { TILE_CREDIT } from '../../src/config';
import { today } from '../../src/core/dates';
import { en } from '../../src/i18n/en';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { Offline } from '../../src/store/remote';
import { signIn, sync } from '../../src/store/sync';
import type { AppState, Catalog, LatLng } from '../../src/types';
import { addDays, item, kind, line, list, price, shop, stall } from '../make';
import leafletStyles from 'leaflet/dist/leaflet.css?raw';
import styles from '../../src/styles.css?raw';

/** Stands in for Leaflet: keeps the handlers, and everything it was ever given. */
const map = vi.hoisted(() => ({ click: null as null | ((e: { latlng: { lat: number; lng: number } }) => void), tileError: null as null | (() => void),
  pins: [] as { at: { lat: number; lng: number }; html: string; tap: () => void }[], given: [] as unknown[] }));
vi.mock('leaflet', () => {
  const make = (extra: object = {}) => {
    const layer: Record<string, unknown> = { addTo: () => layer, on: () => layer, remove: () => {}, fitBounds: () => layer, ...extra };
    return layer;
  };
  const take = <T,>(fn: (...args: any[]) => T) => (...args: unknown[]) => { map.given.push(...args.slice(typeof args[0] === 'object' && args[0] instanceof Element ? 1 : 0)); return fn(...args); };
  return { default: {
    map: take(() => make({ on: (_: string, fn: typeof map.click) => { map.click = fn; } })),
    tileLayer: take(() => { const l: any = make({ on: (_: string, fn: () => void) => { map.tileError = fn; return l; } }); return l; }),
    control: { zoom: take(() => make()) },
    circle: take(() => make({ getBounds: () => [] })),
    latLng: (at: LatLng) => ({ ...at, toBounds: () => [] }),
    layerGroup: take(() => make({ clearLayers: () => { map.pins = []; } })),
    divIcon: take(o => o),
    marker: take((at, o) => {
      const pin = { at, html: o.icon.html, tap: () => {} };
      map.pins.push(pin);
      const m: any = make({ on: (_: string, fn: () => void) => { pin.tap = fn; return m; } });
      return m;
    }),
  } };
});

const DAY = today();
const MARKET = { lat: 10.3, lng: 123.9 };
const EVIL = '<img src=x onerror=alert(1)>';

const design = (): Catalog => ({
  market: { ...MARKET, name: 'Public market', sections: ['Meat', 'Dry goods'] },
  items: [
    item({ id: 'pork' }), item({ id: 'baboy', names: { fil: 'Baboy' }, mergedInto: 'pork' }),
    item({ id: 'rice', names: { en: 'Rice', ceb: 'Bugas' }, type: 'packaged' }),
    item({ id: 'kangkong', names: { en: 'Kangkong' }, usualUnit: 'bundle' }), item({ id: 'tuna', names: { en: 'Tuna' } }),
  ],
  kinds: [kind({ id: 'belly', itemId: 'pork' }), kind({ id: 'ribs', itemId: 'pork', names: { en: 'Ribs' } }),
    kind({ id: 'liempo', itemId: 'pork', names: { fil: 'Liempo' }, mergedInto: 'belly' })],
  places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22', section: 'Dry goods' }), shop({ id: 'A' }),
    shop({ id: 'evil', label: EVIL, lat: 10.302 }), stall({ id: 'gone', label: 'Closed stall', hidden: true })],
  prices: [
    price({ lineId: 'ribs', itemId: 'pork', kindId: 'ribs', placeId: 's1', paid: 30000, date: addDays(DAY, -1) }),
    price({ lineId: 'belly', itemId: 'baboy', kindId: 'liempo', placeId: 'A', paid: 38000, date: DAY }),
    price({ lineId: 'old', itemId: 'pork', placeId: 's1', paid: 10000, date: addDays(DAY, -30) }),
    price({ lineId: 'gone', itemId: 'pork', placeId: 'gone', paid: 5000, date: DAY }),
    price({ lineId: 'rice', itemId: 'rice', placeId: 'A', amount: 5, paid: 24000, date: addDays(DAY, -3) }),
    price({ lineId: 'kilo', itemId: 'kangkong', placeId: 's2', paid: 1000, date: DAY }),
    price({ lineId: 'tali', itemId: 'kangkong', placeId: 's2', unit: 'bundle', paid: 1500, date: DAY }),
  ],
});

async function open(page: string, { state = {}, signedIn = false }: { state?: Partial<AppState>; signedIn?: boolean } = {}) {
  const remote = fakeRemote(design());
  await sync(remote);
  if (signedIn) await signIn(remote, 'a@example.com', '123456');
  update(s => ({ ...s, lang: 'en', ...state }));
  location.hash = page;
  render(<App remote={remote} />);
  return { remote, user: userEvent.setup() };
}
type User = ReturnType<typeof userEvent.setup>;
async function look(user: User, text: string, name: string) {
  await user.type(screen.getByRole('searchbox'), text);
  await user.click(screen.getByRole('button', { name }));
}
const rows = () => within(screen.getByRole('region')).getAllByRole('listitem').map(x => x.textContent!);
const rowOf = (text: string) => within(within(screen.getByRole('region')).getAllByRole('listitem').find(x => x.textContent!.includes(text))!);
const here = (at: LatLng) => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
  getCurrentPosition: (ok: (p: object) => void) => ok({ coords: { latitude: at.lat, longitude: at.lng } }) } });

beforeEach(() => { map.pins = []; map.given = []; map.click = map.tileError = null; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); reset(); location.hash = ''; Reflect.deleteProperty(navigator, 'geolocation'); });

// Prices

test('pork shows every kind, cheapest first, with age and size', async () => {
  const { user } = await open('prices');
  await look(user, 'pork', 'Pork');
  const [ribs, belly] = rows();
  expect(ribs).toMatch(/₱300 per kilo.*Pork, Ribs.*Meat, Stall 9.*₱300 for 1 kg, bought yesterday/);
  expect(belly).toMatch(/₱380 per kilo.*Pork, Belly.*Shop A.*bought today/); // under its merged item and kind
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Pork' }));
});

test('the lowest and highest price are shown over the list, without old ones', async () => {
  const { user } = await open('prices');
  await look(user, 'pork', 'Pork');
  expect(document.querySelector('.beam')!.textContent).toBe('Lowest ₱300Highest ₱380');
  expect([...document.querySelectorAll('.best')].map(x => x.textContent)).toEqual([expect.stringContaining('Pork, Ribs')]);
  await user.click(screen.getByRole('link', { name: en.allPrices }));
  await look(user, 'bugas', 'Rice'); // only one price
  expect(document.querySelector('.beam, .best')).toBeNull();
});

test('with three prices the usual one is shown too', async () => {
  const own = list({ finished: true, date: DAY, lines: [line({ itemId: 'pork', placeId: 's1', bought: 1, paid: 32000 })] });
  const { user } = await open('prices', { state: { lists: [list({}), own] } });
  await look(user, 'pork', 'Pork');
  expect(document.querySelector('.beam')!.textContent).toBe('Lowest ₱300Highest ₱380Usual ₱320');
  expect([...document.querySelectorAll<HTMLElement>('.beam [style]')].map(x => x.style.getPropertyValue('--at')).filter(x => +x < 0 || +x > 1)).toEqual([]);
});

test('each price shows the size it came from', async () => {
  const { user } = await open('prices');
  await look(user, 'bugas', 'Rice');
  expect(rows()).toEqual([expect.stringMatching(/₱48 per kilo.*₱240 for 5 kg, bought 3 days ago/)]);
});

test('old prices come last and say "old" in words, and hidden places are left out', async () => {
  const { user } = await open('prices');
  await look(user, 'pork', 'Pork');
  expect(rows()).toHaveLength(3);
  expect(rows()[2]).toMatch(/₱100 per kilo.*old.*bought 30 days ago/);
  expect(rows()[0]).not.toMatch(/\bold\b/);
});

test('one kind leaves out the others and prices without a kind', async () => {
  const { user } = await open('prices');
  await look(user, 'pork belly', 'Pork, Belly');
  expect(rows()).toEqual([expect.stringContaining('Pork, Belly')]);
});

test('kilos and bundles are never in one list, and the usual unit comes first', async () => {
  const { user } = await open('prices');
  await look(user, 'kangkong', 'Kangkong');
  expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual([en.by_bundle, en.by_kilo]);
  expect(screen.getAllByRole('list').map(l => within(l).queryAllByRole('listitem').length)).toEqual([1, 1]);
  expect(rows()[0]).toContain('sizes vary');
});

test('says so when nothing is found or an item has no price', async () => {
  const { user } = await open('prices');
  await user.type(screen.getByRole('searchbox'), 'zzzzzz');
  expect(screen.getByText('Nothing found for “zzzzzz”.')).toBeTruthy();
  await user.clear(screen.getByRole('searchbox'));
  await look(user, 'tuna', 'Tuna');
  expect(screen.getByText('No price yet for Tuna.')).toBeTruthy();
});

test('what is not found can be added there: a food, or a kind of one', async () => {
  const { user } = await open('prices');
  await user.type(screen.getByRole('searchbox'), 'Durian');
  await user.click(screen.getByRole('button', { name: 'Fresh food' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Durian' }));
  expect(screen.getByText('No price yet for Durian.')).toBeTruthy();
  expect(getState().newItems).toMatchObject([{ names: { en: 'Durian' }, type: 'fresh' }]);
  expect(getState().lists).toEqual([]); // looking up a price puts nothing on the list

  await user.type(screen.getByRole('searchbox'), 'pork cheek');
  await user.click(screen.getByRole('button', { name: en.isKind }));
  await user.click(screen.getByRole('button', { name: 'Pork' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Pork, cheek' }));
});

test('a translation can be added on the price page', async () => {
  const { user } = await open('prices', { signedIn: true });
  await look(user, 'tuna', 'Tuna');
  await user.click(screen.getByRole('button', { name: 'Add a translation of “Tuna”' }));
  await user.type(screen.getByRole('textbox', { name: 'Bisaya' }), 'Bariles');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  act(() => update(s => ({ ...s, lang: 'ceb' })));
  expect(screen.getByRole('heading', { level: 2, name: 'Bariles' })).toBeTruthy();
});

test('offline shows when prices were last loaded', async () => {
  const { remote, user } = await open('prices', { state: { catalogAt: '2026-12-24T23:05:00.000Z' } });
  remote.offline = true;
  await sync(remote);
  expect(screen.getByText(/Prices last loaded: .*25.*7:05/)).toBeTruthy(); // Manila time
  await look(user, 'rice', 'Rice');
  expect(rows()).toHaveLength(1);
});

test('"looks wrong" needs sign-in and is sent once', async () => {
  const { remote, user } = await open('prices');
  const report = vi.spyOn(remote, 'reportPrice');
  await look(user, 'rice', 'Rice');
  await user.click(rowOf('Shop A').getByRole('button', { name: en.looksWrong }));
  const alert = await screen.findByRole('alert');
  expect(within(alert).getByRole('link').getAttribute('href')).toBe('#account');
  expect(report).not.toHaveBeenCalled();

  await act(() => signIn(remote, 'a@example.com', '123456'));
  await user.click(rowOf('Shop A').getByRole('button', { name: en.looksWrong }));
  expect(await screen.findByText(en.markedWrong)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  // Still marked after looking elsewhere.
  await look(user, 'pork', 'Pork');
  await look(user, 'rice', 'Rice');
  expect(screen.queryByRole('button', { name: en.looksWrong })).toBeNull();
  expect(report).toHaveBeenCalledExactlyOnceWith('rice');
});

test('a report that could not be sent says so and can be tried again', async () => {
  const { remote, user } = await open('prices', { signedIn: true });
  vi.spyOn(remote, 'reportPrice').mockRejectedValueOnce(new Offline());
  await look(user, 'rice', 'Rice');
  await user.click(screen.getByRole('button', { name: en.looksWrong }));
  expect(await screen.findByText(en.noSignal)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: en.looksWrong }));
  expect(await screen.findByText(en.markedWrong)).toBeTruthy();
});

test('your own price is shown, but is fixed on the receipt and not reported', async () => {
  const mine = list({ finished: true, date: DAY, lines: [line({ itemId: 'tuna', placeId: 's1', bought: 1, paid: 20000, ticked: true })] });
  const { user } = await open('prices', { state: { lists: [mine] } });
  await look(user, 'tuna', 'Tuna');
  expect(rows()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: en.looksWrong })).toBeNull();
});

// Map

test('a tapped pin opens the latest prices of that place, newest first', async () => {
  await open('map');
  await waitFor(() => expect(map.pins).toHaveLength(3));
  expect(screen.getByText(TILE_CREDIT).compareDocumentPosition(document.querySelector('.map')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  act(() => map.pins[0].tap());
  expect(screen.getByRole('heading', { level: 2, name: 'Public market' })).toBeTruthy();
  expect(rows()).toHaveLength(4); // all stalls together
  expect(rows()[0]).toContain('bought today');
  expect(rows()[3]).toMatch(/old.*bought 30 days ago/);
});

test('map text keeps the size of the page, though the Leaflet styles load later', () => {
  const css = styles + leafletStyles;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  document.body.insertAdjacentHTML('beforeend', '<div class="map leaflet-container"></div>');
  expect(getComputedStyle(document.querySelector('.map')!).fontSize).toBe('17px');
  document.head.lastElementChild!.remove();
  document.body.lastElementChild!.remove();
});

test('an own new item stays open when a sync gives it another id', async () => {
  const { remote, user } = await open('prices', { signedIn: true, state: { newItems: [item({ id: 'mine', names: { en: 'Goat' } })] } });
  await remote.addItem(item({ id: 'theirs', names: { en: 'Goat' } }), 'en');
  await look(user, 'goat', 'Goat');
  await act(() => sync(remote));
  expect(screen.getByRole('heading', { level: 2, name: 'Goat' })).toBeTruthy();
});

test('the same places are in a list, which still works when the map does not', async () => {
  const { user } = await open('map');
  await waitFor(() => expect(map.tileError).toBeTruthy());
  act(() => map.tileError!());
  expect(screen.getByRole('alert').textContent).toBe(en.mapFailed);
  await user.click(screen.getByRole('button', { name: /Shop A/ }));
  expect(rows()).toHaveLength(2);
  expect(rows()[0]).toContain('Pork, Belly');
});

test('a shop named <img onerror> appears as plain text', async () => {
  const { user } = await open('map');
  await waitFor(() => expect(map.pins).toHaveLength(3));
  await user.click(screen.getByRole('button', { name: new RegExp('<img') }));
  expect(screen.getByRole('heading', { level: 2, name: EVIL })).toBeTruthy();
  expect(document.querySelector('img')).toBeNull();
  expect(JSON.stringify(map.given)).not.toContain('<img'); // Leaflet never hears the name
});

// A new shop

const shopping = () => open('shop', { state: { lists: [list({ lines: [line({ id: 'l1', itemId: 'pork', ticked: true, bought: 1 })] })] } });
const newPlaces = () => getState().newPlaces;
const addShop = () => screen.queryByRole('button', { name: en.addShop });
const tapMap = async (at: LatLng) => { await waitFor(() => expect(map.click).toBeTruthy()); act(() => map.click!({ latlng: at })); };

test('a new shop needs a name and a confirmed pin within 3 km', async () => {
  const { user } = await shopping();
  await user.click(screen.getByRole('button', { name: en.newShop }));
  await user.type(screen.getByRole('textbox', { name: en.shopName }), ' Aling  Nena ');
  expect(addShop()).toBeNull();
  await tapMap({ lat: 10.33, lng: 123.9 }); // 3.3 km away
  expect(screen.getByRole('alert').textContent).toContain('about 3.3 km');
  expect(addShop()).toBeNull();
  await tapMap({ lat: 10.303, lng: 123.9 });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('The pin is about 330 m from the market.')).toBeTruthy();
  expect(newPlaces()).toEqual([]); // not until it is confirmed
  await user.click(addShop()!);
  expect(newPlaces()).toMatchObject([{ type: 'shop', label: 'Aling Nena', section: null, lat: 10.303, lng: 123.9 }]);
  expect(getState().lists[0].lines[0].placeId).toBe(newPlaces()[0].id);
});

test('"I’m here now" sets the pin, and nothing is kept unless it is confirmed', async () => {
  here({ lat: 10.3012345, lng: 123.9 });
  const { user } = await shopping();
  await user.click(screen.getByRole('button', { name: en.newShop }));
  await user.click(screen.getByRole('button', { name: en.hereNow }));
  await waitFor(() => expect(map.pins).toMatchObject([{ at: { lat: 10.3012345, lng: 123.9 } }]));
  expect(addShop()).toBeNull(); // no name yet
  expect(JSON.stringify(getState()) + JSON.stringify({ ...localStorage })).not.toContain('10.3012345');
});

test('a shop already there is offered instead of adding it twice', async () => {
  const { user } = await shopping();
  await user.click(screen.getByRole('button', { name: en.newShop }));
  await user.type(screen.getByRole('textbox', { name: en.shopName }), 'shop a');
  await tapMap(MARKET);
  expect(addShop()).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Shop A' }));
  expect(newPlaces()).toEqual([]);
  expect(getState().lists[0].lines[0].placeId).toBe('A');
});
