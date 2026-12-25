// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { t, type Key } from '../../src/i18n';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { signIn, sync } from '../../src/store/sync';
import type { Price } from '../../src/types';
import { addDays, item, kind, price, stall } from '../make';

const DAY = today();
const SELLER = 'seller@example.com', OWNER = 'owner@example.com';
const pork = item({ id: 'pork' }), belly = kind({ id: 'belly', itemId: 'pork' });
const nine = stall({ id: 'nine' }), ten = stall({ id: 'ten', label: 'Stall 10' });
let fake: ReturnType<typeof fakeRemote>;
let user: ReturnType<typeof userEvent.setup>;

const say = (key: Key, vars?: Record<string, string | number>) => t('en', key, vars);
const has = (key: Key, vars?: Record<string, string | number>) => screen.findByText(say(key, vars));
const tap = async (key: Key) => user.click(await screen.findByRole('button', { name: say(key) }));
const rows = () => screen.queryAllByRole('listitem').map(x => x.textContent!);
const code = async () => (await fake.myStore())!.id.slice(0, 4).toUpperCase();
const go = (page: string) => act(() => { location.hash = page; window.dispatchEvent(new HashChangeEvent('hashchange')); });
const offer = (o: object = {}) => ({ lineId: null, itemId: 'pork', kindId: null, amount: 1, unit: 'kg' as const, paid: 36500, ...o });

async function start({ as = SELLER, prices = [] as Price[], store = false, approved = false, page = 'store' } = {}) {
  fake = fakeRemote({ market: { name: 'Market', lat: 10.3, lng: 123.9, sections: ['Meat'] }, items: [pork], kinds: [belly], places: [nine, ten], prices });
  if (store) {
    await fake.verifyCode(SELLER, '123456');
    await fake.openStore('nine');
    const { id } = (await fake.myStore())!;
    await fake.saveStorePrice(offer());
    if (approved) await fake.ownerSetStore(id, true);
  }
  await sync(fake);
  if (as) await signIn(fake, as, '123456');
  update(s => ({ ...s, lang: 'en' }));
  location.hash = page;
  render(<App remote={fake} />);
}

beforeEach(() => { user = userEvent.setup(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); reset(); location.hash = ''; });

test('the page is found under Account, and asks a visitor to sign in', async () => {
  await start({ as: '', page: 'account' });
  expect(screen.getByRole('link', { name: say('storeLink') }).getAttribute('href')).toBe('#store');
  go('store');
  await has('storeSignIn');
});

test('someone asks to post for their stall, then waits with a code', async () => {
  await start();
  const ask = await screen.findByRole('button', { name: say('storeAsk') }) as HTMLButtonElement;
  expect(ask.disabled).toBe(true);
  await user.selectOptions(screen.getByLabelText(say('place')), 'Meat, Stall 9');
  await user.click(ask);
  await screen.findByRole('heading', { name: 'Meat, Stall 9' });
  await has('storeWaiting', { code: await code() });
});

test('a place that already has a store is explained', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await start({ as: 'other@example.com', store: true, approved: true });
  await user.selectOptions(await screen.findByLabelText(say('place')), 'Meat, Stall 9');
  await tap('storeAsk');
  await has('storeNotOpened');
});

test('a stall and an item typed here are sent before they are used', async () => {
  await start();
  await tap('newStall');
  await user.selectOptions(screen.getByLabelText(say('section')), 'Meat');
  await user.type(screen.getByLabelText(say('placeName')), 'Stall 77');
  await tap('addStall');
  await tap('storeAsk');
  await screen.findByRole('heading', { name: 'Meat, Stall 77' });
  await user.type(screen.getByRole('searchbox', { name: say('whatSell') }), 'Longganisa');
  await tap('typeFresh');
  await user.type(await screen.findByLabelText(say('storePrice')), '250');
  await tap('saveNames');
  await waitFor(() => expect(rows()).toEqual([expect.stringMatching(/₱250 per kilo.*Longganisa.*posted by the store today/)]));
  expect(getState()).toMatchObject({ newItems: [], newPlaces: [] });
});

test('a price is posted for a kind and an amount, and shoppers see who posted it once approved', async () => {
  await start({ store: true });
  await has('storeWaiting', { code: await code() });
  await user.type(screen.getByRole('searchbox', { name: say('whatSell') }), 'pork');
  await user.click(screen.getByRole('button', { name: 'Pork' }));
  await user.selectOptions(await screen.findByLabelText(say('kind')), 'Belly');
  await user.type(screen.getByLabelText(say('storePrice')), '190');
  const amount = screen.getByLabelText(say('priceIsFor'));
  await user.clear(amount);
  await user.type(amount, '500');
  await user.selectOptions(screen.getByLabelText(say('unit')), 'g');
  await tap('saveNames');
  await has('storePriceSaved', { name: 'Pork, Belly' });
  expect((await fake.myStore())!.prices).toHaveLength(2);
  expect(getState().catalog!.prices).toEqual([]);

  await fake.ownerSetStore((await fake.myStore())!.id, true);
  await act(async () => { await sync(fake); });
  go('prices/pork');
  await waitFor(() => expect(rows()).toEqual([
    expect.stringMatching(/₱365 per kilo.*Meat, Stall 9.*posted by the store today/),
    expect.stringMatching(/₱380 per kilo.*Pork, Belly.*₱190 for 500 g, posted by the store today/),
  ]));
});

test('a price far from the usual one is asked about first', async () => {
  await start({ store: true, prices: ['a', 'b', 'c'].map(placeId => price({ itemId: 'pork', placeId, paid: 36000, date: DAY })) });
  const save = vi.spyOn(fake, 'saveStorePrice');
  await tap('changePrice');
  const paid = () => screen.getByLabelText(say('storePrice'));
  await user.clear(paid());
  await user.type(paid(), '36');
  await tap('saveNames');
  await has('isThatRight');
  expect(save).not.toHaveBeenCalled();
  await user.type(paid(), '0');
  expect(screen.queryByText(say('isThatRight'))).toBeNull();
  await tap('saveNames');
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  await tap('changePrice');
  await user.clear(paid());
  await user.type(paid(), '36');
  await tap('saveNames');
  await tap('oddKeep');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
});

test('a price can be changed and removed', async () => {
  await start({ store: true });
  await tap('changePrice');
  const paid = screen.getByLabelText(say('storePrice')) as HTMLInputElement;
  expect(paid.value).toBe('365');
  await user.clear(paid);
  expect((screen.getByRole('button', { name: say('saveNames') }) as HTMLButtonElement).disabled).toBe(true);
  await user.type(paid, '370.50');
  await tap('saveNames');
  await waitFor(() => expect(rows()).toEqual([expect.stringContaining('₱370.50 per kilo')]));
  await user.click(await screen.findByRole('button', { name: say('remove') }));
  await has('noStorePrices');
});

test('old prices say so, and one tap makes them all new again', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(addDays(DAY, -9)) });
  await start({ store: true });
  await screen.findByText(/posted by the store today/);
  expect(screen.queryByRole('button', { name: say('confirmPrices') })).toBeNull();
  cleanup();
  vi.setSystemTime(Date.parse(DAY));
  render(<App remote={fake} />);
  expect(await screen.findByText(/posted by the store 9 days ago/)).toBeTruthy();
  expect(screen.getByText('old')).toBeTruthy();
  await tap('confirmPrices');
  await screen.findByText(/posted by the store today/);
  expect(screen.queryByText('old')).toBeNull();
});

test('no signal says so and can be tried again', async () => {
  await start({ store: true });
  await screen.findByText(/posted by the store today/);
  fake.offline = true;
  await user.click(screen.getByRole('button', { name: say('remove') }));
  await has('noSignal');
  expect(rows()).toHaveLength(1);
  cleanup();
  render(<App remote={fake} />);
  await has('noSignal');
  fake.offline = false;
  await tap('reload');
  await screen.findByText(/posted by the store today/);
});

test('removing the store needs a second tap', async () => {
  await start({ store: true, approved: true });
  await has('storeApproved');
  await tap('closeStore');
  await has('closeStoreText');
  expect(await fake.myStore()).not.toBeNull();
  await tap('deleteYes');
  await screen.findByRole('button', { name: say('storeAsk') });
  await waitFor(() => expect(getState().catalog!.prices).toEqual([]));
});

test('the owner checks the code, approves the store, and can remove it after a second tap', async () => {
  const row = () => screen.findByRole('group', { name: 'Meat, Stall 9' });
  const press = async (key: Key) => user.click(within(await row()).getByRole('button', { name: say(key) }));
  await start({ as: OWNER, store: true, page: 'owner' });
  const { stores: [store] } = await fake.ownerQueue();
  within(await row()).getByText(say('storeCheck', { code: store.id.slice(0, 4).toUpperCase() }));
  await press('approve');
  await waitFor(async () => within(await row()).getByText(say('storeIsApproved')));
  expect(getState().catalog!.prices).toMatchObject([{ byStore: true, paid: 36500 }]);
  await press('removeStore');
  within(await row()).getByText(say('removeStoreText'));
  expect((await fake.ownerQueue()).stores).toHaveLength(1);
  await press('deleteYes');
  await waitFor(() => expect(screen.queryByRole('group')).toBeNull());
  expect(getState().catalog!.prices).toEqual([]);
});
