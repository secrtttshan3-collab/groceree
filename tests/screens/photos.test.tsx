// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/App';
import { today } from '../../src/core/dates';
import { t, type Key } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { dateText } from '../../src/i18n/units';
import { shrink } from '../../src/shrink';
import { fakeRemote, type FakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { getPhotos, loadPhotos } from '../../src/store/photos';
import { sync } from '../../src/store/sync';
import type { Catalog, Line } from '../../src/types';
import { item, jpeg, line, list, price, shop, stall } from '../make';
import { memoryDisk, standInDialog } from '../photos';

vi.mock('../../src/shrink');
standInDialog();

const DAY = today();
const FILE = new File(['picture'], 'stall.jpg', { type: 'image/jpeg' });

const design = (): Catalog => ({
  market: { lat: 10.3, lng: 123.9, name: 'Public market', sections: ['Meat'] },
  items: [item({ id: 'pork' }), item({ id: 'beef', names: { en: 'Beef' } }), item({ id: 'rice', names: { en: 'Rice' }, type: 'packaged' })],
  kinds: [],
  places: [stall({ id: 's1' }), stall({ id: 's2', label: 'Stall 22' }), shop({ id: 'A' })],
  prices: [price({ itemId: 'pork', placeId: 's1', date: DAY }), price({ itemId: 'rice', placeId: 'A', date: DAY })],
});
const pork = (o: Partial<Line> = {}) => line({ id: 'l1', itemId: 'pork', placeId: 's1', ...o });
const beef = (o: Partial<Line> = {}) => line({ id: 'l2', itemId: 'beef', placeId: 's1', ...o });
const bought = { ticked: true, bought: 1 };

let disk: ReturnType<typeof memoryDisk>;
let remote: FakeRemote;

beforeEach(async () => {
  vi.mocked(shrink).mockReset().mockResolvedValue(jpeg('new'));
  await loadPhotos(disk = memoryDisk());
  remote = fakeRemote(design());
});
afterEach(async () => { vi.restoreAllMocks(); reset(); location.hash = ''; await loadPhotos(memoryDisk()); });

async function open(page: string, ...lines: Line[]) {
  await sync(remote);
  update(s => ({ ...s, lang: 'en', lists: [list({ id: 'open', shared: false, lines })] }));
  location.hash = page;
  render(<App remote={remote} />);
  return userEvent.setup();
}
/** An approved store at this place, with a photo. */
async function openStore(placeId: string) {
  await remote.verifyCode('seller@example.com', '123456');
  await remote.openStore(placeId);
  await remote.saveStorePhoto(jpeg('store'));
  const { id, waitingPhoto } = (await remote.myStore())!;
  await remote.verifyCode('owner@example.com', '123456');
  await remote.ownerSetStore(id, true, waitingPhoto!.id);
  await remote.signOut();
}
const row = (name: string) => within(screen.getByRole('group', { name }));
const offer = () => screen.queryByLabelText(en.takeStallPhoto);
const photo = (whose: Key, place = 'Meat, Stall 9') => `Photo of ${place}. ${en[whose]}`;
const findPhoto = (whose: Key, place?: string) => screen.findByRole('button', { name: photo(whose, place) });
const finishButton = () => screen.getByRole('button', { name: en.finish }) as HTMLButtonElement;

test('after ticking, one tap takes a photo, and it is there the next time', async () => {
  const user = await open('shop', pork());
  expect(offer()).toBeNull();
  await user.click(screen.getByRole('checkbox', { name: /Pork/ }));
  expect(screen.getByText(en.photoOnlyYou)).toBeTruthy();
  await user.upload(offer()!, FILE);
  const button = await findPhoto('photoYours');
  await waitFor(() => expect(document.activeElement).toBe(button));
  expect(offer()).toBeNull();
  expect(screen.queryByText(en.photoOnlyYou)).toBeNull();

  act(() => update(s => ({ ...s, lists: [list({ id: 'next', lines: [pork({ id: 'l9' })] })] })));
  expect(await findPhoto('photoYours')).toBeTruthy();
  act(() => { location.hash = 'list'; });
  await screen.findByRole('heading', { level: 1, name: en.tabList });
  expect(await findPhoto('photoYours')).toBeTruthy();
});

test('a photo that is saved while a price is being typed does not take the focus', async () => {
  let finishShrinking!: (jpeg: string) => void;
  vi.mocked(shrink).mockReturnValue(new Promise(done => { finishShrinking = done; }));
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  const box = row('Pork').getByLabelText(en.paid);
  await user.type(box, '12');
  await act(async () => finishShrinking(jpeg('new')));
  await findPhoto('photoYours');
  await user.keyboard('5');
  expect(document.activeElement).toBe(box);
  expect((box as HTMLInputElement).value).toBe('125');
});

test('two things from one stall are asked about once, and both show the photo', async () => {
  const user = await open('shop', pork(bought), beef(bought));
  expect(screen.getAllByLabelText(en.takeStallPhoto)).toHaveLength(1);
  await user.upload(row('Pork').getByLabelText(en.takeStallPhoto), FILE);
  await waitFor(() => expect(screen.getAllByRole('button', { name: photo('photoYours') })).toHaveLength(2));
});

test('nothing is offered without a place, or where the store has a photo', async () => {
  await openStore('s1');
  await open('shop', pork(bought), beef({ ...bought, placeId: null }));
  expect(await findPhoto('photoFromStore')).toBeTruthy();
  expect(offer()).toBeNull();
});

test('a shop is called a shop', async () => {
  await open('shop', pork({ ...bought, placeId: 'A' }));
  expect(screen.getByLabelText(en.takeShopPhoto)).toBeTruthy();
});

test('changing the place shows the photo of the new place, or offers one', async () => {
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  await findPhoto('photoYours');
  const place = row('Pork').getByRole('combobox', { name: 'Place' });
  await user.selectOptions(place, 's2');
  expect(screen.queryByRole('button', { name: /^Photo of/ })).toBeNull();
  expect(offer()).toBeTruthy();
  await user.selectOptions(place, 's1');
  expect(await findPhoto('photoYours')).toBeTruthy();
});

test('a photo opens large, and can be replaced or removed', async () => {
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  await user.click(await findPhoto('photoYours'));
  const large = () => within(screen.getByRole('dialog', { name: 'Meat, Stall 9' }));
  expect(large().getByText(t('en', 'photoYoursOn', { date: dateText(DAY, 'en') }))).toBeTruthy();
  vi.mocked(shrink).mockResolvedValue(jpeg('newer'));
  await user.upload(large().getByLabelText(en.takeNewPhoto), FILE);
  await waitFor(() => expect(getPhotos()).toMatchObject([{ jpeg: jpeg('newer') }]));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await user.click(await findPhoto('photoYours'));
  await user.click(large().getByRole('button', { name: en.close }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(await findPhoto('photoYours'));
  await user.click(large().getByRole('button', { name: en.removePhoto }));
  await waitFor(() => expect(document.activeElement).toBe(offer()));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(getPhotos()).toEqual([]);
});

test('a photo that cannot be removed says so and stays', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  await user.click(await findPhoto('photoYours'));
  vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('blocked'));
  await user.click(screen.getByRole('button', { name: en.removePhoto }));
  expect((await screen.findByRole('alert')).textContent).toBe(en.tryAgain);
  expect(await findPhoto('photoYours')).toBeTruthy();
});

test('a photo of a store opens with "Take my own", and the own one then comes first', async () => {
  await openStore('s1');
  const user = await open('shop', pork(bought));
  await user.click(await findPhoto('photoFromStore'));
  const large = within(screen.getByRole('dialog', { name: 'Meat, Stall 9' }));
  expect(large.getByText(t('en', 'photoFromStoreOn', { date: dateText(DAY, 'en') }))).toBeTruthy();
  expect(large.queryByRole('button', { name: en.removePhoto })).toBeNull();
  await user.upload(large.getByLabelText(en.takeMyOwn), FILE);
  await user.click(await findPhoto('photoYours'));
  await user.click(screen.getByRole('button', { name: en.removePhoto }));
  expect(await findPhoto('photoFromStore')).toBeTruthy();
});

test('a trip shows the photo at each stall, and at a shop', async () => {
  await openStore('A');
  const user = await open('shop', pork(bought), line({ id: 'l3', itemId: 'rice', placeId: null }));
  await user.upload(offer()!, FILE);
  await findPhoto('photoYours');
  act(() => {
    update(s => ({ ...s, lists: s.lists.map(l => ({ ...l, lines: l.lines.map(x => ({ ...x, ticked: false, bought: null, placeId: null })) })) }));
    location.hash = 'trips';
  });
  const card = (await screen.findByRole('heading', { level: 2, name: en.tripTwo })).closest('details')!;
  await user.click(card.querySelector('summary')!);
  expect(within(card).getByRole('button', { name: photo('photoYours') }).closest('.entry')!.textContent).toContain('Pork');
  expect(await within(card).findByRole('button', { name: photo('photoFromStore', 'Shop A') })).toBeTruthy();
});

test('a picture that cannot be read says so, and the same one can be tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(shrink).mockRejectedValueOnce(new Error('not a picture'));
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  expect((await screen.findByRole('alert')).textContent).toBe(en.photoUnreadable);
  expect(finishButton().disabled).toBe(false);
  expect((offer() as HTMLInputElement).files).toHaveLength(0); // or picking the same one would change nothing
  await user.upload(offer()!, FILE);
  expect(await findPhoto('photoYours')).toBeTruthy();
});

test('a full phone says so, and the receipt can still be finished', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  disk.full = true;
  const user = await open('shop', pork(bought));
  await user.upload(offer()!, FILE);
  expect((await screen.findByRole('alert')).textContent).toBe(en.photoNotSaved);
  await user.click(finishButton());
  expect(getState().lists.filter(l => l.finished)).toHaveLength(1);
});
