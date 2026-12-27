// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { sync } from '../../src/store/sync';
import type { AppState, Catalog } from '../../src/types';
import { addDays, item, kind, line, list, price, stall } from '../make';

const DAY = today();

const catalog = (): Catalog => ({
  market: { lat: 10.3, lng: 123.9, name: 'Public market', sections: ['Meat', 'Dry goods'] },
  items: [
    item({ id: 'pork' }), item({ id: 'rice', names: { en: 'Rice' }, type: 'packaged' }), item({ id: 'eggs', names: { en: 'Eggs' }, usualUnit: 'piece' }),
    item({ id: 'soap', names: { en: 'Laundry soap' }, type: 'packaged', usualUnit: 'piece' }), item({ id: 'onions', names: { en: 'Onions' } }),
  ],
  kinds: [kind({ id: 'belly', itemId: 'pork' }), kind({ id: 'ribs', itemId: 'pork', names: { en: 'Ribs' } })],
  places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22', section: 'Dry goods' })],
  prices: [
    price({ lineId: 'eggs-s2', itemId: 'eggs', placeId: 's2', unit: 'piece', amount: 12, paid: 9000, date: DAY }),
    price({ itemId: 'pork', kindId: 'ribs', placeId: 's1', paid: 32000, date: DAY }),
  ],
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
  expect(screen.getByRole('combobox', { name: 'Compare with' }).textContent).toMatch(/\d{4}: ₱414$/); // short, or a narrow phone cuts off the amount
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
  expect(screen.queryByRole('button', { name: 'Compare with an earlier receipt', hidden: true })).toBeNull(); // sixty receipts open slowly, so each is filled on a tap
  const older = [...document.querySelectorAll<HTMLElement>('details > .sum')][1];
  await user.click(older);
  await user.click(await screen.findByRole('button', { name: 'Compare with an earlier receipt' }));
  expect(screen.getByText(/^Onions: ₱25 per bundle, was ₱20 per bundle, .*vary/)).toBeTruthy();
});

test('the same item bought by the kilo now and by the pile before says which is which', async () => {
  const onions = (days: number, unit: 'kg' | 'pile') => list({ finished: true, date: addDays(DAY, -days), lines: [line({ itemId: 'onions', unit, bought: 1, paid: 3000 })] });
  await open('receipts', { lists: [onions(3, 'pile'), onions(0, 'kg')] });
  expect(screen.getByText('Only on this receipt: Onions (by the kilo)')).toBeTruthy();
  expect(screen.getByText('Only on the earlier receipt: Onions (by the pile)')).toBeTruthy();
});

test('this month is on top, with earlier months inside', async () => {
  await open('receipts', { lists: [latest(), list({ finished: true, date: '2025-11-03', lines: [line({ itemId: 'rice', bought: 1, paid: 5000 })] })] });
  const months = screen.getByRole('heading', { name: 'This month: ₱476' }).closest('details')!;
  expect(within(months).getByText(/2025: ₱50$/)).toBeTruthy();
});

test('the last six months are drawn once two of them have shopping', async () => {
  const day = today();
  const before = addDays(`${day.slice(0, 7)}-01`, -1);
  await open('receipts', { lists: [latest(), list({ finished: true, date: before, lines: [line({ itemId: 'rice', bought: 1, paid: 23800 })] })] });
  expect([...document.querySelectorAll<HTMLElement>('.columns i')].map(i => i.style.height)).toEqual(['0%', '0%', '0%', '0%', '50%', '100%']);
  act(() => update(s => ({ ...s, lists: s.lists.filter(l => l.date !== before) })));
  expect(document.querySelector('.columns')).toBeNull();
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

const eggs = () => list({ finished: true, date: DAY, lines: [line({ itemId: 'eggs', unit: 'piece', bought: 12, paid: 9600, placeId: 's1' })] });

test('a receipt says where an item costs less', async () => {
  await open('receipts', { lists: [eggs()] });
  expect(screen.getByText(/Next time: ₱6 less at Dry goods, Stall 22/).textContent).toContain('₱90 for 12 pieces, bought today');
});

test('a tip from a store says that the store posted it', async () => {
  const prices = [price({ itemId: 'eggs', placeId: 's2', unit: 'piece', amount: 12, paid: 9000, date: DAY, byStore: true })];
  await open('receipts', { lists: [eggs()], catalog: { ...catalog(), prices } });
  const tip = screen.getByText(/Next time: ₱6 less at Dry goods, Stall 22/).textContent;
  expect(tip).toContain('₱90 for 12 pieces, posted by the store today');
  expect(tip).not.toContain('bought');
});

test('a cheaper similar kind is named, with no saving claimed', async () => {
  await open('receipts', { lists: [latest()] });
  expect(screen.getByText(/Similar at Meat, Stall 9: Pork, Ribs, ₱320 per kilo/).textContent).toContain('₱320 for 1 kg, bought today');
  expect(screen.queryByText(/Next time/)).toBeNull();
});

test('a price this shopper marked as wrong is never a tip', async () => {
  await open('receipts', { lists: [eggs()], reportedIds: ['eggs-s2'] });
  expect(screen.queryByText(/Next time/)).toBeNull();
});

test('signing in is also about helping others', async () => {
  await open('receipts', { lists: [eggs()] });
  expect(screen.getByText(/help other shoppers/).textContent).toContain('only on this phone');
});
