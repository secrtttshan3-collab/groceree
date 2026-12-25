// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { sync } from '../../src/store/sync';
import type { AppState, Catalog } from '../../src/types';
import { addDays, item, kind, line, list, stall } from '../make';

const DAY = today();

const catalog = (): Catalog => ({
  market: { lat: 10.3, lng: 123.9, name: 'Public market', sections: ['Meat', 'Dry goods'] },
  items: [
    item({ id: 'pork' }), item({ id: 'rice', names: { en: 'Rice' }, type: 'packaged' }), item({ id: 'eggs', names: { en: 'Eggs' }, usualUnit: 'piece' }),
    item({ id: 'soap', names: { en: 'Laundry soap' }, type: 'packaged', usualUnit: 'piece' }), item({ id: 'onions', names: { en: 'Onions' } }),
  ],
  kinds: [kind({ id: 'belly', itemId: 'pork' })],
  places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22', section: 'Dry goods' })],
  prices: [],
});

async function open(page: string, state: Partial<AppState> = {}) {
  const remote = fakeRemote(catalog());
  await sync(remote);
  update(s => ({ ...s, lang: 'en', ...state }));
  location.hash = page;
  render(<App remote={remote} />);
  return userEvent.setup();
}

afterEach(() => { reset(); location.hash = ''; });

const before = () => list({ id: 'before', finished: true, date: addDays(DAY, -5), updatedAt: '2026-12-20T00:00:00.000Z', lines: [
  line({ itemId: 'pork', kindId: 'belly', bought: 1, paid: 38000 }), line({ itemId: 'onions', bought: 0.5, paid: 3400 })] });
const latest = () => list({ id: 'now', finished: true, date: DAY, updatedAt: '2026-12-25T00:00:00.000Z', lines: [
  line({ itemId: 'pork', kindId: 'belly', bought: 1.2, paid: 43800 }), line({ itemId: 'soap', unit: 'piece', bought: 1, paid: 3800 })] });

test('the newest receipt is compared with the one before', async () => {
  await open('receipts', { lists: [before(), latest()] });
  expect(screen.getByText('This time you spent ₱62 more.')).toBeTruthy();
  for (const text of ['How much you bought: ₱76 more', 'Different items: ₱4 more', 'Prices: ₱18 less',
    'Pork, Belly: ₱365 per kilo, was ₱380 per kilo', 'Only on this receipt: Laundry soap', 'Only on the earlier receipt: Onions'])
    expect(screen.getByText(text)).toBeTruthy();
});

test('another earlier receipt can be picked, and deleting it goes back to the one before', async () => {
  const oldest = list({ id: 'oldest', finished: true, date: addDays(DAY, -9), updatedAt: '2026-12-16T00:00:00.000Z',
    lines: [line({ itemId: 'rice', bought: 1, paid: 47600 })] });
  const user = await open('receipts', { lists: [oldest, before(), latest()] });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Compare with' }), 'oldest');
  expect(screen.getByText('You spent the same both times.')).toBeTruthy();
  act(() => update(s => ({ ...s, lists: s.lists.filter(l => l.id !== 'oldest') })));
  expect(screen.getByText('This time you spent ₱62 more.')).toBeTruthy();
});

test('an older receipt is compared after a tap, and a bundle says that sizes vary', async () => {
  const onions = (days: number, paid: number) => list({ finished: true, date: addDays(DAY, -days), updatedAt: '2026-12-10T00:00:00.000Z',
    lines: [line({ itemId: 'onions', unit: 'bundle', bought: 1, paid })] });
  const user = await open('receipts', { lists: [onions(9, 2000), onions(7, 2500), latest()] });
  expect(screen.queryByText(/per bundle, was/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Compare with an earlier receipt', hidden: true }));
  expect(screen.getByText(/^Onions: ₱25 per bundle, was ₱20 per bundle, .*vary/)).toBeTruthy();
});

test('this month is on top, with earlier months inside', async () => {
  await open('receipts', { lists: [latest(), list({ finished: true, date: '2025-11-03', lines: [line({ itemId: 'rice', bought: 1, paid: 5000 })] })] });
  const months = screen.getByText('This month: ₱476').closest('details')!;
  expect(within(months).getByText(/2025: ₱50$/)).toBeTruthy();
});

test('buy these again fills the list and opens it', async () => {
  const user = await open('receipts', { lists: [latest()] });
  await user.click(screen.getByRole('button', { name: 'Buy these again' }));
  expect(await screen.findByRole('group', { name: 'Laundry soap' })).toBeTruthy();
  expect(getState().lists.find(l => !l.finished)!.lines).toMatchObject([{ itemId: 'pork', wanted: 1.2, paid: null }, { itemId: 'soap', paid: null }]);
  expect(getState().shopDate).toBeUndefined();
});

test('a first receipt has nothing to compare with', async () => {
  await open('receipts', { lists: [latest()] });
  expect(screen.queryByText(/Compare with/)).toBeNull();
});
