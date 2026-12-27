// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { en } from '../../src/i18n/en';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { sync } from '../../src/store/sync';
import type { AppState, Catalog, Line, Price } from '../../src/types';
import { addDays, item, kind, line, list, price, shop, stall } from '../make';

const DAY = today();

const design = (): Catalog => ({
  market: { lat: 10.3, lng: 123.9, name: 'Public market', sections: ['Meat', 'Dry goods'] },
  items: [
    item({ id: 'pork' }), item({ id: 'rice', names: { en: 'Rice', ceb: 'Bugas' }, type: 'packaged' }),
    item({ id: 'eggs', names: { en: 'Eggs' }, usualUnit: 'piece' }), item({ id: 'tuna', names: { en: 'Tuna' } }),
    item({ id: 'baboy', names: { fil: 'Baboy' }, mergedInto: 'pork' }),
  ],
  kinds: [kind({ id: 'belly', itemId: 'pork' }), kind({ id: 'liempo', itemId: 'pork', names: { fil: 'Liempo' }, mergedInto: 'belly' })],
  places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22', section: 'Dry goods' }), stall({ id: 's3', label: 'Stall 8' }), shop({ id: 'A' })],
  prices: ([{ placeId: 's1' }, { placeId: 's2' }, { placeId: 'A' }] as Partial<Price>[])
    .map(p => price({ itemId: 'pork', kindId: 'belly', paid: 38000, date: DAY, ...p })),
});
const belly = (o: Partial<Line> = {}) => line({ id: 'l1', itemId: 'pork', kindId: 'belly', placeId: 's1', ...o });
const eggs = (o: Partial<Line> = {}) => line({ id: 'l2', itemId: 'eggs', wanted: 12, unit: 'piece', placeId: 's2', ...o });
const paidBelly = (o: Partial<Line> = {}) => belly({ id: 'r1', ticked: true, bought: 1.2, paid: 43800, ...o });
const receipt = (o: object = {}) => list({ id: 'done', finished: true, date: DAY, lines: [paidBelly()], ...o });

async function open(page: string, state: Partial<AppState> = {}) {
  const remote = fakeRemote(design());
  await sync(remote);
  update(s => ({ ...s, lang: 'en', ...state }));
  location.hash = page;
  render(<App remote={remote} />);
  return userEvent.setup();
}
const shopping = (...lines: Line[]) => open('shop', { lists: [list({ id: 'open', shared: false, lines })] });
const group = (name: string) => within(screen.getByRole('group', { name }));
const openList = () => getState().lists.find(l => !l.finished)!;
const receipts = () => getState().lists.filter(l => l.finished);
const tick = (name: RegExp) => screen.getByRole('checkbox', { name });
const finishButton = () => screen.getByRole('button', { name: 'Finish and save receipt' }) as HTMLButtonElement;
const openDetails = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByText(en.changeDetails));
async function retype(user: ReturnType<typeof userEvent.setup>, box: HTMLElement, text: string) {
  await user.clear(box);
  await user.type(box, text);
}

afterEach(() => { vi.useRealTimers(); reset(); location.hash = ''; });

test('a full errand: list, trip, tick, pay, receipt', async () => {
  const user = await open('list');
  await user.type(screen.getByRole('searchbox'), 'pork belly');
  await user.click(screen.getByRole('button', { name: 'Pork, Belly' }));
  await user.click(screen.getByRole('link', { name: 'See where to buy' }));
  const card = (await screen.findByRole('heading', { name: 'One stop' })).closest('details')!;
  await user.click(card.querySelector('summary')!);
  await user.click(within(card).getByRole('button', { name: 'Start shopping' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Shopping' })).toBeTruthy();
  const planned = openList().lines[0].placeId;
  expect(planned).toBeTruthy();

  await user.click(tick(/Pork, Belly/));
  const row = group('Pork, Belly');
  await openDetails(user);
  expect((row.getByRole('combobox', { name: 'Place' }) as HTMLSelectElement).value).toBe(planned);
  await retype(user, row.getByRole('textbox', { name: 'Amount bought' }), '1.2');
  await user.type(row.getByRole('textbox', { name: 'Total paid (₱)' }), '438');
  expect(row.getByText('₱365').parentElement!.textContent).toBe('₱365 per kilo');
  await user.click(finishButton());

  expect(await screen.findByText('Personal record, not an official receipt')).toBeTruthy();
  expect(screen.getByText('₱438', { selector: '.tag b' }).parentElement!.textContent).toBe('Total ₱438');
  expect(receipts()).toMatchObject([{ date: DAY, dirty: true, lines: [{ bought: 1.2, paid: 43800, placeId: planned }] }]);
  expect(openList().lines).toEqual([]);
  expect(receipts()[0].id).not.toBe(openList().id);
});

test('the price comes first, and a known place stays folded away', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }), eggs());
  expect(screen.getByText('1 of 2 bought')).toBeTruthy();
  const row = screen.getByRole('group', { name: 'Pork, Belly' });
  expect(within(row).getAllByRole('textbox')[0]).toBe(within(row).getByRole('textbox', { name: 'Total paid (₱)' }));
  const details = within(row).getByText(en.changeDetails).closest('details')!;
  // A wrong amount is a wrong price per kilo, and without the kind the price tells others little.
  for (const field of [within(row).getByRole('textbox', { name: 'Amount bought' }), within(row).getByRole('combobox', { name: en.kind })]) expect(details.contains(field)).toBe(false);
  expect(details.open).toBe(false);
  expect(details.querySelector('summary')!.textContent).toContain('Meat, Stall 9');
  await openDetails(user);
  await user.selectOptions(within(row).getByRole('combobox', { name: 'Place' }), '');
  await user.click(finishButton());
  expect(receipts()).toHaveLength(1);
});

test('the price to expect stays in sight while haggling, with what is paid and still to buy', async () => {
  const user = await shopping(belly({ wanted: 2 }), eggs());
  expect(group('Pork, Belly').getByText('Price to expect: ₱380 per kilo (Total ₱760)')).toBeTruthy();
  expect(screen.getByText('Paid so far: ₱0')).toBeTruthy();
  expect(screen.getByText('Still to buy: about ₱760 (not counting things with no price: 1)')).toBeTruthy();
  await user.click(tick(/Pork/));
  expect(group('Pork, Belly').getByText(/^Price to expect: ₱380 per kilo/)).toBeTruthy();
  await user.type(screen.getByRole('textbox', { name: 'Total paid (₱)' }), '700');
  expect(screen.getByText('Paid so far: ₱700')).toBeTruthy();
  expect(screen.queryByText(/^Still to buy/)).toBeNull(); // the eggs have no price
});

test('what is bought folds into one line when the next thing is ticked', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1.2, paid: 43800 }), eggs({ ticked: true, bought: 12, paid: 9000 }), line({ id: 'l3', itemId: 'rice' }));
  const fold = (name: string) => screen.getByRole('group', { name }).querySelector('details')!;
  expect([fold('Pork, Belly').open, fold('Eggs').open]).toEqual([false, false]);
  expect(fold('Pork, Belly').querySelector('summary')!.textContent).toContain('1.2 kg, ₱438');
  await user.click(fold('Eggs').querySelector('summary')!);
  await waitFor(() => expect(fold('Eggs').open).toBe(true));
  await user.click(tick(/Rice/));
  await waitFor(() => expect([fold('Eggs').open, fold('Rice').open]).toEqual([false, true]));
});

test('what holds up the receipt is unfolded', async () => {
  const user = await shopping(belly({ ticked: true, bought: null }), eggs({ ticked: true, bought: 12, paid: 9000 }));
  const fold = screen.getByRole('group', { name: 'Pork, Belly' }).querySelector('details')!;
  expect(fold.open).toBe(true); // it has no price yet
  await user.click(fold.querySelector('summary')!);
  await waitFor(() => expect(fold.open).toBe(false));
  await user.click(finishButton());
  await waitFor(() => expect(fold.open).toBe(true));
  expect(document.activeElement).toBe(group('Pork, Belly').getByRole('textbox', { name: 'Amount bought' }));
});

test('each stall is named once', async () => {
  await shopping(belly(), line({ id: 'l3', itemId: 'tuna', placeId: 's1' }), eggs(), line({ id: 'l4', itemId: 'rice', placeId: 'A' }));
  expect(screen.getAllByRole('heading').filter(h => h.tagName !== 'H1').map(h => h.textContent)).toEqual(['Public market', 'Meat, Stall 9', 'Dry goods, Stall 22', 'Shop A']);
});

test('without a place the details start open, because the price would not be shared', async () => {
  await shopping(belly({ ticked: true, bought: 1, placeId: null }));
  expect(screen.getByText(en.changeDetails).closest('details')!.open).toBe(true);
});

test('details that hold up the receipt are opened', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  const details = screen.getByText(en.changeDetails).closest('details')!;
  act(() => update(s => ({ ...s, lists: s.lists.map(l => ({ ...l, lines: l.lines.map(x => ({ ...x, placeId: 'gone' })) })) })));
  expect(details.open).toBe(false);
  await user.click(finishButton());
  expect(details.open).toBe(true);
  expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Place' }));
});

test('without an account, the thank-you leads to signing in and shares nothing by itself', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1, paid: 38000 }), eggs({ ticked: true, bought: 12 }));
  await user.click(finishButton());
  expect(await screen.findByRole('heading', { name: en.thanks })).toBeTruthy();
  expect(screen.getByText(/^Prices you can share: 1\./)).toBeTruthy(); // the eggs have no price
  expect(screen.getByRole('link', { name: en.shareMine }).getAttribute('href')).toBe('#account');
  expect(receipts()[0].shared).toBe(false);
  await user.click(screen.getByRole('link', { name: en.notNow }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: en.thanks })).toBeNull());
});

test('with an account, the thank-you says what is shared, and can share it again', async () => {
  const user = await open('shop', { accountId: 'me', lists: [list({ lines: [belly({ ticked: true, bought: 1, paid: 38000 })] })] });
  await user.click(finishButton());
  expect(await screen.findByText(/^Prices you are sharing: 1\./)).toBeTruthy();
  expect(screen.getByRole('link', { name: en.seePoints }).getAttribute('href')).toBe('#account');
  await user.click(screen.getByRole('checkbox', { name: 'Share these prices' }));
  await user.click(screen.getByRole('button', { name: en.shareMine }));
  expect(receipts()[0]).toMatchObject({ shared: true, dirty: true });
});

test('with no price to share, the thank-you says how and does not offer it', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1, paid: 38000, placeId: null }));
  await user.click(finishButton());
  expect(await screen.findByText(en.nothingToShare)).toBeTruthy();
  expect(screen.queryByRole('link', { name: en.shareMine })).toBeNull();
});

test.each([[35000, true], [38000, false], [40000, false]])('paying %i centavos after 38000: says less was paid? %s', async (paid, less) => {
  const before = receipt({ date: addDays(DAY, -7), lines: [paidBelly({ bought: 1, paid: 38000 })] });
  const user = await open('shop', { lists: [before, list({ id: 'open', lines: [belly({ ticked: true, bought: 1, paid })] })] });
  await user.click(finishButton());
  await screen.findByRole('heading', { name: en.thanks });
  expect(screen.queryByText('For the same things, you paid ₱30 less than last time.') !== null).toBe(less);
  expect(screen.queryByText(/less than last time/) !== null).toBe(less);
});

test('nothing ticked, nothing to finish', async () => {
  const user = await shopping(belly());
  expect(finishButton().disabled).toBe(true);
  await user.click(tick(/Pork/));
  expect(finishButton().disabled).toBe(false);
  expect(openList().lines[0].bought).toBe(1); // what was wanted
});

test('shopping can start from the list, without any trip', async () => {
  const user = await open('list', { lists: [list({ lines: [eggs()] })] });
  await user.click(screen.getByRole('link', { name: 'Start shopping' }));
  expect(await screen.findByRole('checkbox', { name: /Eggs/ })).toBeTruthy();
});

test('an item not on the list can be added while shopping', async () => {
  const user = await shopping(belly());
  await user.type(screen.getByRole('searchbox'), 'bugas');
  await user.click(screen.getByRole('button', { name: 'Rice' }));
  expect(group('Rice').getByRole('textbox', { name: 'Total paid (₱)' })).toBeTruthy();
  expect(openList().lines[1]).toMatchObject({ itemId: 'rice', ticked: true, bought: null }); // 1 would be a guess
  await user.click(finishButton());
  expect(receipts()).toEqual([]);
});

test('a brand new item gets its own unit and is named', async () => {
  const user = await shopping(belly());
  await user.type(screen.getByRole('searchbox'), 'Haircut');
  await user.click(screen.getByRole('button', { name: 'Service' }));
  expect(openList().lines[1].unit).toBe('visit');
  expect(screen.getByText('Added to your list: Haircut')).toBeTruthy();
});

test('an odd price asks before saving, and can be kept', async () => {
  // Merged ids still find the usual price.
  const user = await shopping(belly({ itemId: 'baboy', kindId: 'liempo', ticked: true, bought: 1 }));
  const paid = screen.getByRole('textbox', { name: 'Total paid (₱)' });
  await user.type(paid, '3800');
  await user.click(finishButton());
  expect(screen.getByRole('alert').textContent).toContain('Is that right?');
  expect(screen.getByRole('alert').textContent).toContain('₱380 per kilo');
  expect(receipts()).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'No, fix it' }));
  expect(document.activeElement).toBe(paid);
  await user.click(finishButton());
  await user.click(screen.getByRole('button', { name: 'Yes, save it' }));
  expect(receipts()[0].lines[0].paid).toBe(380000);
});

test('unclear money shows a message and saves nothing', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  const paid = screen.getByRole('textbox', { name: 'Total paid (₱)' });
  await user.type(paid, '1,5');
  expect(openList().lines[0].paid).toBeNull();
  await user.click(finishButton());
  expect(screen.getByText(/like 438/)).toBeTruthy();
  expect(document.activeElement).toBe(paid);
  expect(receipts()).toEqual([]);
});

test('a missing amount blocks finishing', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  await user.clear(screen.getByRole('textbox', { name: 'Amount bought' }));
  await user.click(finishButton());
  expect(receipts()).toEqual([]);
});

test('a blank price stays on the receipt', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  await user.click(finishButton());
  expect(receipts()[0].lines).toMatchObject([{ itemId: 'pork', paid: null }]);
  expect((await screen.findAllByText(/no price/)).length).toBe(1);
});

test('unticked items are on the next list', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1, paid: 38000 }), eggs({ bought: 12, paid: 9000 }));
  await user.click(finishButton());
  expect(openList()).toMatchObject({ id: 'open', dirty: true, lines: [{ id: 'l2', bought: null, paid: null, ticked: false }] });
  expect(receipts()[0].lines).toHaveLength(1);
});

test('the date can go back but not forward', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  const date = screen.getByLabelText('Date bought') as HTMLInputElement;
  expect([date.value, date.max]).toEqual([DAY, DAY]);
  fireEvent.change(date, { target: { value: addDays(DAY, 1) } });
  await user.click(finishButton());
  expect(receipts()).toEqual([]);
  fireEvent.change(date, { target: { value: addDays(DAY, -2) } });
  await user.click(finishButton());
  expect(receipts()[0].date).toBe(addDays(DAY, -2));
});

test('a new stall needs a section and a name, and shows similar ones first', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1, placeId: null }));
  await user.click(screen.getByRole('button', { name: 'Add a stall' }));
  const name = screen.getByRole('textbox', { name: 'Name or number' });
  await user.type(name, 'stall9');
  expect(screen.queryByRole('button', { name: 'Add this stall' })).toBeNull();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Section' }), 'Meat');
  expect(screen.getByRole('button', { name: 'Meat, Stall 9' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Meat, Stall 8' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add this stall' })).toBeNull(); // the same stall
  await retype(user, name, 'Aling Nena');
  await user.click(screen.getByRole('button', { name: 'Add this stall' }));
  expect(getState().newPlaces).toMatchObject([{ type: 'stall', section: 'Meat', label: 'Aling Nena' }]);
  expect(openList().lines[0].placeId).toBe(getState().newPlaces[0].id);
});

test('recent places come first', async () => {
  await open('shop', { lists: [receipt({ lines: [paidBelly({ placeId: 'A' })] }), list({ lines: [belly({ ticked: true, bought: 1, placeId: null })] })] });
  const options = within(screen.getByRole('combobox', { name: 'Place' })).getAllByRole('option');
  expect(options[1].textContent).toBe('Shop A');
});

test('a new kind shows similar kinds first, then is added', async () => {
  const user = await open('list');
  const box = () => screen.getByRole('searchbox');
  await user.type(box(), 'pork bely');
  await user.click(screen.getByRole('button', { name: /A kind of/ }));
  await user.click(screen.getByRole('button', { name: 'Pork' }));
  expect(screen.getByRole('button', { name: 'Pork, Belly' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(getState().newKinds).toEqual([]);

  await user.type(box(), 'pork cheek');
  await user.click(screen.getByRole('button', { name: /A kind of/ }));
  await user.click(screen.getByRole('button', { name: 'Pork' }));
  expect(getState().newKinds).toMatchObject([{ itemId: 'pork', names: { en: 'cheek' } }]);
  expect(openList().lines).toMatchObject([{ itemId: 'pork', kindId: getState().newKinds[0].id }]);
  expect(screen.getByText('Added to your list: Pork, cheek')).toBeTruthy();
});

test('the box says how to add what is not listed, until something is typed', async () => {
  const user = await open('list');
  const box = screen.getByRole('searchbox', { description: en.notListed });
  await user.type(box, 'Durian');
  expect(screen.queryByText(en.notListed)).toBeNull();
  expect(screen.getByRole('group', { name: '“Durian” is new. To add it, choose what it is:' })).toBeTruthy();
});

describe('a translation', () => {
  const durian = item({ id: 'durian', names: { en: 'Durian' } });
  const native = kind({ id: 'native', itemId: 'durian', names: { en: 'Native' } });
  const listed = (state: Partial<AppState> = {}) => open('list', { newItems: [durian], newKinds: [native], lists: [list({ lines: [line({ itemId: 'durian' })] })], ...state });
  const button = (name: string) => screen.getByRole('button', { name: `Add a translation of “${name}”` });
  const field = (name: string) => screen.getByRole('textbox', { name });

  test('is given for the missing languages only, then shown and found', async () => {
    const user = await listed();
    await user.click(button('Durian'));
    expect(screen.queryByRole('textbox', { name: 'English' })).toBeNull();
    expect(document.activeElement).toBe(field('Filipino'));
    await user.type(field('Filipino'), ' Duryan ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(getState().newNames).toEqual([{ type: 'item', id: 'durian', names: { fil: 'Duryan' } }]);
    expect(document.activeElement).toBe(screen.getByText(en.nameOnPhone));
    await user.click(button('Durian')); // Bisaya is still missing
    expect(screen.queryByRole('textbox', { name: 'Filipino' })).toBeNull();
    await user.type(field('Bisaya'), 'Dulyan');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('button', { name: /Add a translation/ })).toBeNull();
    act(() => update(s => ({ ...s, lang: 'fil' })));
    expect(group('Duryan')).toBeTruthy();
    await user.type(screen.getByRole('searchbox'), 'dulyan');
    expect(screen.getByRole('button', { name: 'Duryan' })).toBeTruthy();
  });

  test('says others will see it when signed in', async () => {
    const user = await listed({ accountId: 'me' });
    await user.click(button('Durian'));
    await user.type(field('Bisaya'), 'Dulyan');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(en.nameSaved)).toBeTruthy();
  });

  test('needs a name, and can be left', async () => {
    const user = await listed();
    await user.click(button('Durian'));
    await user.type(field('Filipino'), '  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe(en.nameNeeded);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(button('Durian'));
    expect(getState().newNames).toEqual([]);
  });

  test('of a kind has its own button, and none is offered when every name is there', async () => {
    const full = { en: 'Pork', fil: 'Baboy', ceb: 'Baboy' };
    const user = await listed({ newItems: [{ ...durian, names: full }], lists: [list({ lines: [line({ itemId: 'durian', kindId: 'native' })] })] });
    expect(screen.getAllByRole('button', { name: /Add a translation/ })).toEqual([button('Native')]);
    await user.click(button('Native'));
    await user.type(field('Bisaya'), 'Lumad');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(getState().newNames).toEqual([{ type: 'kind', id: 'native', names: { ceb: 'Lumad' } }]);
  });
});

test('a kind name used by one item can be added to another', async () => {
  const user = await open('list');
  await user.type(screen.getByRole('searchbox'), 'belly');
  await user.click(screen.getByRole('button', { name: /A kind of/ }));
  await user.type(screen.getByRole('searchbox'), 'tuna');
  await user.click(screen.getByRole('button', { name: 'Tuna' }));
  expect(getState().newKinds).toMatchObject([{ itemId: 'tuna', names: { en: 'belly' } }]);
});

test('editing or deleting a receipt marks it to send', async () => {
  const user = await open('receipts', { lists: [receipt()] });
  await user.click(screen.getByRole('button', { name: 'Fix this receipt' }));
  await retype(user, screen.getByRole('textbox', { name: 'Total paid (₱)' }), '450');
  expect(receipts()[0]).toMatchObject({ dirty: false, lines: [{ paid: 43800 }] }); // half-typed prices are never shared
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(receipts()[0]).toMatchObject({ id: 'done', dirty: true, lines: [{ id: 'r1', paid: 45000 }] });
  expect(receipts()[0].updatedAt > '2026-12-25T00:00:00.000Z').toBe(true);

  await user.click(screen.getByRole('button', { name: 'Delete this receipt' }));
  expect(receipts()).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'Yes, delete it for good' }));
  expect(receipts()).toEqual([]);
  expect(getState().deletedListIds).toEqual(['done']);
});

test('a receipt shows the last price paid and the week', async () => {
  const earlier = receipt({ id: 'before', date: addDays(DAY, -14), lines: [paidBelly({ id: 'r0', bought: 1, paid: 38000 })] });
  await open('receipts', { lists: [earlier, receipt()] });
  expect(screen.getByText(/last time ₱380 per kilo/)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'This week: ₱438' })).toBeTruthy();
});

test('a signed-in shopper can make a receipt private', async () => {
  const user = await open('receipts', { accountId: 'me', lists: [receipt()] });
  expect(screen.queryByText(/only on this phone/)).toBeNull();
  await user.click(screen.getByRole('checkbox', { name: 'Share these prices' }));
  expect(receipts()[0]).toMatchObject({ shared: false, dirty: true });
});

test('without an account: "only on this phone", and no share switch', async () => {
  await open('receipts', { lists: [receipt({ shared: false })] });
  expect(screen.getByText(/only on this phone/)).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
});

test('prices held back by the daily limit are counted', async () => {
  await open('receipts', { accountId: 'me', lists: [receipt()], heldCount: 7 });
  expect(screen.getByText(/daily limit/).textContent).toContain('7');
});

test('what was typed survives closing the page midway', async () => {
  const user = await shopping(belly());
  await user.click(tick(/Pork/));
  await retype(user, screen.getByRole('textbox', { name: 'Amount bought' }), '1.2');
  await user.type(screen.getByRole('textbox', { name: 'Total paid (₱)' }), '438.5');
  cleanup();
  window.dispatchEvent(new StorageEvent('storage', { key: 'searchmy' })); // read back from the phone
  render(<App remote={fakeRemote(design())} />);
  await waitFor(() => expect((tick(/Pork/) as HTMLInputElement).checked).toBe(true));
  expect((screen.getByRole('textbox', { name: 'Amount bought' }) as HTMLInputElement).value).toBe('1.2');
  expect((screen.getByRole('textbox', { name: 'Total paid (₱)' }) as HTMLInputElement).value).toBe('438.50');
});

test('a place can be cleared again', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }));
  await openDetails(user);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Place' }), '');
  expect(openList().lines[0].placeId).toBeNull();
});

test('an unknown place is never shown as another one', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1, placeId: 'gone' }));
  const place = screen.getByRole('combobox', { name: 'Place' }) as HTMLSelectElement;
  expect(place.selectedOptions[0].textContent).toContain('not found');
  await user.click(finishButton());
  expect(receipts()).toEqual([]);
  await user.selectOptions(place, 's1');
  await user.click(finishButton());
  expect(receipts()).toHaveLength(1);
});

test('the picked date survives another page, and is used once', async () => {
  const user = await shopping(belly({ ticked: true, bought: 1 }), eggs());
  fireEvent.change(screen.getByLabelText('Date bought'), { target: { value: addDays(DAY, -2) } });
  await user.click(screen.getByRole('link', { name: 'Back to the list' }));
  await user.click(await screen.findByRole('link', { name: 'Start shopping' }));
  await screen.findByLabelText('Date bought');
  await user.click(finishButton());
  expect(receipts()[0].date).toBe(addDays(DAY, -2));
  location.hash = 'shop';
  expect((await screen.findByLabelText('Date bought') as HTMLInputElement).value).toBe(DAY);
});

test('clearing the date while fixing goes back to the date it had', async () => {
  const date = addDays(DAY, -5);
  const user = await open('receipts', { lists: [receipt({ date })] });
  await user.click(screen.getByRole('button', { name: 'Fix this receipt' }));
  const box = screen.getByLabelText('Date bought') as HTMLInputElement;
  fireEvent.change(box, { target: { value: addDays(DAY, -1) } });
  fireEvent.change(box, { target: { value: '' } });
  expect(box.value).toBe(date);
});

test('removing the only line never saves an empty receipt', async () => {
  const user = await open('receipts', { lists: [receipt({ lines: [paidBelly({ bought: 1, paid: 380000 })] })] });
  await user.click(screen.getByRole('button', { name: 'Fix this receipt' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('Is that right?')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Remove' }));
  expect(screen.queryByRole('button', { name: 'Yes, save it' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
});

async function signedIn(page: string) {
  const remote = fakeRemote(design());
  await remote.verifyCode('me', '123456');
  await sync(remote);
  update(s => ({ ...s, lang: 'en', accountId: 'me' }));
  location.hash = page;
  render(<App remote={remote} />);
  return { remote, user: userEvent.setup(), syncNow: () => act(() => sync(remote)) };
}
const AHEAD = new Date(Date.now() + 600_000).toISOString(); // saved by a phone whose clock is fast

test('a stall that turns out to exist keeps its new id in a receipt being fixed', async () => {
  const { remote, user, syncNow } = await signedIn('receipts');
  await remote.saveList(receipt());
  await syncNow();
  await remote.addPlace(stall({ id: 'theirs', label: 'Nena' })); // someone else, since the last sync
  await user.click(screen.getByRole('button', { name: 'Fix this receipt' }));
  await openDetails(user);
  await user.click(screen.getByRole('button', { name: 'Add a stall' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Section' }), 'Meat');
  await user.type(screen.getByRole('textbox', { name: 'Name or number' }), 'Nena');
  await user.click(screen.getByRole('button', { name: 'Add this stall' }));
  await syncNow();
  expect((screen.getByRole('combobox', { name: 'Place' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe('Meat, Nena');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(receipts()[0].lines[0].placeId).toBe('theirs');
});

test('making a receipt private holds when the server copy has a later time', async () => {
  const { remote, user, syncNow } = await signedIn('receipts');
  await remote.saveList(receipt({ updatedAt: AHEAD }));
  await syncNow();
  await user.click(screen.getByRole('checkbox', { name: 'Share these prices' }));
  await syncNow();
  expect(receipts()[0].shared).toBe(false);
  expect((await remote.myLists())[0].shared).toBe(false);
});

test('what was bought does not come back when the server list has a later time', async () => {
  const { remote, user, syncNow } = await signedIn('shop');
  await remote.saveList(list({ id: 'open', updatedAt: AHEAD, lines: [belly({ ticked: true, bought: 1 })] }));
  await syncNow();
  await user.click(finishButton());
  await syncNow();
  expect(openList().lines).toEqual([]);
});

test('a receipt not yet on the server says so, until it is', async () => {
  const { user, syncNow } = await signedIn('receipts');
  act(() => update(s => ({ ...s, lists: [receipt({ dirty: true })] })));
  const notice = screen.getByText(en.notSavedYet);
  expect(within(notice).getByRole('link', { name: 'Account' }).getAttribute('href')).toBe('#account');
  await syncNow();
  expect(screen.queryByText(en.notSavedYet)).toBeNull();
  await user.click(screen.getByRole('checkbox', { name: 'Share these prices' }));
  expect(screen.getByText(en.notSavedYet)).toBeTruthy();
});

test('finishing on a later day keeps the day of the first tick', async () => {
  const user = await shopping(belly(), eggs());
  await user.click(tick(/Pork/));
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
  await user.click(tick(/Eggs/));
  await user.click(finishButton());
  expect(receipts()[0].date).toBe(DAY);
  expect(getState().shopDate).toBeUndefined();
});

test('adding a bought item also starts the day, and with nothing ticked the day is forgotten', async () => {
  const user = await shopping(belly());
  await user.type(screen.getByRole('searchbox'), 'bugas');
  await user.click(screen.getByRole('button', { name: 'Rice' }));
  expect(getState().shopDate).toBe(DAY);
  await user.click(screen.getByRole('link', { name: 'Back to the list' }));
  await user.click(within(await screen.findByRole('group', { name: 'Rice' })).getByRole('button', { name: 'Remove' }));
  expect(getState().shopDate).toBeUndefined();
  await user.click(screen.getByRole('link', { name: 'Start shopping' }));
  await user.click(await screen.findByRole('checkbox', { name: /Pork/ }));
  fireEvent.change(screen.getByLabelText('Date bought'), { target: { value: addDays(DAY, -2) } });
  await user.click(tick(/Pork/));
  expect(getState().shopDate).toBeUndefined();
});

test('a new item that turns out to exist is followed while its kind is being asked', async () => {
  const { remote, user, syncNow } = await signedIn('list');
  await remote.addItem(item({ id: 'theirs', names: { en: 'Goat' } }), 'en'); // someone else, since the last sync
  await remote.addKind(kind({ id: 'leg', itemId: 'theirs', names: { en: 'Leg' } }));
  await user.type(screen.getByRole('searchbox'), 'Goat');
  await user.click(screen.getByRole('button', { name: 'Fresh food' }));
  const mine = getState().newItems[0].id;
  act(() => update(s => ({ ...s, newKinds: [kind({ itemId: mine, names: { en: 'Shank' } })] })));
  await user.type(screen.getByRole('searchbox'), 'goat shanks');
  await user.click(screen.getByRole('button', { name: /A kind of/ }));
  await user.click(screen.getByRole('button', { name: 'Goat' }));
  await syncNow();
  expect(screen.getByText('Added to your list: Goat')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /as a new kind of Goat/ }));
  expect(getState().newKinds).toMatchObject([{ itemId: 'theirs' }]);
  expect(openList().lines[1].itemId).toBe('theirs');
});
