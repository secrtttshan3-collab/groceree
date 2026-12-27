// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { en } from '../../src/i18n/en';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { sync } from '../../src/store/sync';
import type { Line, Price } from '../../src/types';
import { addDays, item, line, list, price, stall } from '../make';

const DAY = today();
const PRICES: Partial<Price>[] = [
  { itemId: 'pork', placeId: 's1', paid: 38000, date: DAY }, { itemId: 'pork', placeId: 's2', paid: 36000, date: DAY },
  { itemId: 'rice', placeId: 's1', paid: 5000, date: addDays(DAY, -2) },
  { itemId: 'fish', placeId: 's1', paid: 9900, date: addDays(DAY, -8) }, // too old for fresh food
];

async function open(page = '', { prices = PRICES, lines = [] }: { prices?: Partial<Price>[]; lines?: Line[] } = {}) {
  const remote = fakeRemote({
    market: { lat: 10.3, lng: 123.9, name: 'Public market', sections: ['Meat'] }, kinds: [],
    items: [item({ id: 'eggs', names: { en: 'Eggs' } }), item({ id: 'pork' }), item({ id: 'rice', names: { en: 'Rice' }, type: 'packaged' }), item({ id: 'fish', names: { en: 'Fish' } })],
    places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 2' })], prices: prices.map(p => price(p)),
  });
  await sync(remote);
  update(s => ({ ...s, lang: 'en', lists: lines.length ? [list({ lines })] : [] }));
  location.hash = page;
  render(<App remote={remote} />);
  return userEvent.setup();
}
const openLines = () => getState().lists.find(l => !l.finished)!.lines;
const priceRows = () => screen.getAllByRole('button').filter(b => b.textContent!.includes('₱')).map(b => b.textContent);
const common = () => within(screen.getByRole('list', { name: en.commonItems })).getAllByRole('button') as HTMLButtonElement[];

afterEach(() => { reset(); location.hash = ''; });

test('a newcomer sees what the app is for, and one current price for each item, newest first', async () => {
  await open();
  expect(screen.getByRole('heading', { level: 1, name: en.pitch })).toBeTruthy();
  expect(priceRows()).toEqual([expect.stringMatching(/Pork.*Meat, Stall 2.*bought today.*₱360 per kilo/), expect.stringMatching(/Rice.*₱50 per kilo/)]);
});

test('before anyone has posted, it asks for the first price', async () => {
  const user = await open('', { prices: [] });
  expect(screen.getByText(en.beFirst.replace('{market}', 'Public market'))).toBeTruthy();
  await user.click(screen.getByRole('link', { name: en.addPaid }));
  expect(await screen.findByRole('searchbox', { name: en.whatBought })).toBeTruthy();
});

test('the items with the most prices come first, and a second tap adds nothing', async () => {
  const user = await open();
  expect(common().map(b => b.textContent)).toEqual(['Pork', 'Rice', 'Fish', 'Eggs']);
  await user.dblClick(common()[0]);
  expect(openLines()).toMatchObject([{ itemId: 'pork', kindId: null, ticked: false }]);
  expect(common()[0].disabled).toBe(true);
  expect(screen.getByRole('heading', { level: 1, name: en.tabList })).toBeTruthy();
  expect(screen.queryByRole('link', { name: en.addPaid })).toBeNull(); // Start shopping does the same
});

test('tapping a price shows every place for that item, and the phone’s own Back shows all prices', async () => {
  const user = await open();
  await user.click(screen.getByRole('button', { name: /^Pork.*₱360/ }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Pork' })).toBeTruthy();
  expect(within(screen.getByRole('region')).getAllByRole('listitem')).toHaveLength(2);
  expect(location.hash).toBe('#prices/pork'); // a page of its own, so Back leads here and not off this page
  expect(screen.getByRole('link', { name: en.allPrices }).getAttribute('href')).toBe('#prices');
  await user.click(screen.getByRole('link', { name: en.tabPrices })); // the tab does it too
  await waitFor(() => expect(priceRows()).toHaveLength(2));
  await user.click(screen.getByRole('button', { name: /^Rice.*₱50/ }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Rice' })).toBeTruthy();
});

test('a removed thing can be put back where it was', async () => {
  const user = await open('list', { lines: ['pork', 'rice', 'fish'].map(id => line({ id, itemId: id, wanted: 2 })) });
  const before = openLines();
  await user.click(within(screen.getByRole('group', { name: 'Rice' })).getByRole('button', { name: en.remove }));
  expect(openLines()).toMatchObject([{ id: 'pork' }, { id: 'fish' }]);
  expect(screen.getByText('Removed: Rice').getAttribute('role')).toBe('status');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: en.undo })));
  await user.click(screen.getByRole('button', { name: en.undo }));
  expect(openLines()).toEqual(before);
  expect(screen.queryByRole('button', { name: en.undo })).toBeNull();
});

test('the last thing on the list can be put back too', async () => {
  const user = await open('list', { lines: [line({ id: 'pork', itemId: 'pork' })] });
  await user.click(screen.getByRole('button', { name: en.remove }));
  await user.click(screen.getByRole('button', { name: en.undo }));
  expect(openLines()).toMatchObject([{ id: 'pork' }]);
});

test('each thing on the list is one short row, and only one is open', async () => {
  const user = await open('list', { lines: ['pork', 'rice'].map(id => line({ id, itemId: id, wanted: 2 })) });
  const fold = (name: string) => screen.getByRole('group', { name }).querySelector('details')!;
  expect([fold('Pork'), fold('Rice')].map(d => [d.open, d.querySelector('summary')!.textContent])).toEqual([[false, 'Pork2 kgfrom ₱360 per kilo'], [false, 'Rice2 kgfrom ₱50 per kilo']]);
  await user.click(fold('Pork').querySelector('summary')!);
  await waitFor(() => expect(fold('Pork').open).toBe(true));
  await user.click(fold('Rice').querySelector('summary')!);
  await waitFor(() => expect([fold('Pork').open, fold('Rice').open]).toEqual([false, true]));
  expect(within(screen.getByRole('group', { name: 'Rice' })).getAllByRole('option').map(o => (o as HTMLOptionElement).value)).not.toContain('pile'); // nobody sells it so
});

test('an item with no price can get its first one, starting at the price box', async () => {
  const user = await open('prices');
  await user.type(screen.getByRole('searchbox'), 'eggs');
  await user.click(screen.getByRole('button', { name: 'Eggs' }));
  await user.click(screen.getByRole('button', { name: en.addPaid }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: en.paid })));
  expect(openLines()).toMatchObject([{ itemId: 'eggs', ticked: true, bought: null }]);
});

test('a price for something already on the list ticks it there', async () => {
  const user = await open('prices/pork', { lines: [line({ id: 'rice', itemId: 'rice' }), line({ id: 'pork', itemId: 'pork', wanted: 2 })] });
  await user.click(screen.getByRole('button', { name: en.addPaid }));
  await waitFor(() => expect(location.hash).toBe('#shop/pork'));
  expect(openLines()).toMatchObject([{ id: 'rice', ticked: false }, { id: 'pork', ticked: true, bought: 2 }]);
});

test('an address with an unknown item still opens Prices', async () => {
  await open('prices/gone');
  expect(screen.getByRole('heading', { level: 1, name: en.tabPrices })).toBeTruthy();
  expect(priceRows()).toHaveLength(2);
});
