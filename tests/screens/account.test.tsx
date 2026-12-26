// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CONTACT } from '../../src/config';
import { today } from '../../src/core/dates';
import { t, type Key } from '../../src/i18n';
import { AccountScreen } from '../../src/screens/AccountScreen';
import { OwnerScreen } from '../../src/screens/OwnerScreen';
import { PrivacyScreen } from '../../src/screens/PrivacyScreen';
import { fakeRemote } from '../../src/store/fakeRemote';
import { getState, reset, update } from '../../src/store/local';
import { getPhotos, loadPhotos, saveOwnPhoto } from '../../src/store/photos';
import { Offline } from '../../src/store/remote';
import { signIn, sync } from '../../src/store/sync';
import type { ShoppingList } from '../../src/types';
import { item, jpeg, kind, line, list, price, stall } from '../make';
import { memoryDisk } from '../photos';

const pork = item();
const meatStall = stall();
const market = { name: 'Market', lat: 10.3, lng: 123.9, sections: ['Meat'] };
let fake: ReturnType<typeof fakeRemote>;
let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup();
  fake = fakeRemote({ market, items: [pork], kinds: [], places: [meatStall], prices: [] });
  update(s => ({ ...s, lang: 'en' }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); reset(); });

const say = (key: Key, vars?: Record<string, string | number>) => t('en', key, vars);
const button = (key: Key, vars?: Record<string, string | number>) => screen.getByRole('button', { name: say(key, vars) });
const tap = (key: Key) => user.click(button(key));
const has = (key: Key, vars?: Record<string, string | number>) => screen.findByText(say(key, vars));
const seed = (o: Partial<ShoppingList> = {}) => {
  const l = list({ finished: true, shared: false, dirty: true, lines: [line({ itemId: pork.id, placeId: meatStall.id, bought: 1, paid: 36500, ticked: true })], ...o });
  update(s => ({ ...s, lists: [...s.lists, l] }));
  return l;
};
/** A shared receipt of n different things, so for n points. */
const receiptOf = (n: number) => list({
  finished: true, dirty: true, date: today(),
  lines: Array.from({ length: n }, () => line({ itemId: crypto.randomUUID(), placeId: meatStall.id, bought: 1, paid: 5000, ticked: true })),
});
/** A list the server refuses, so it stays unsent. */
const refuseLists = () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(fake, 'saveList').mockRejectedValue(new Error('refused'));
};
async function askForCode(email = 'a@example.com') {
  await user.type(await screen.findByLabelText(say('email')), email);
  await tap('sendCode');
  return screen.findByLabelText(say('code'));
}
async function signInOnScreen(email?: string) {
  await user.type(await askForCode(email), '123456');
  await tap('signIn');
}

test('email, then 6-digit code, then signed in', async () => {
  const request = vi.spyOn(fake, 'requestCode');
  render(<AccountScreen remote={fake} />);
  expect(screen.getByRole('link', { name: say('privacyLink') }).getAttribute('href')).toBe('#privacy');
  const code = await askForCode();
  expect(request).toHaveBeenCalledExactlyOnceWith('a@example.com');
  expect(code.getAttribute('autocomplete')).toBe('one-time-code');
  await user.type(code, '123 456');
  await tap('signIn');
  await has('signedIn');
  expect(getState().accountId).toBe('a@example.com');
});

test('a new code can be asked for after 60 seconds', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const request = vi.spyOn(fake, 'requestCode');
  render(<AccountScreen remote={fake} />);
  await askForCode();
  expect((screen.getByRole('button', { name: /^Send a new code/ }) as HTMLButtonElement).disabled).toBe(true);
  act(() => { vi.advanceTimersByTime(61_000); });
  await tap('resend');
  expect(request).toHaveBeenCalledTimes(2);
});

test('a wrong or expired code explains itself and allows another try', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<AccountScreen remote={fake} />);
  const code = await askForCode();
  await user.type(code, '000000');
  await tap('signIn');
  await has('codeWrong');
  await user.clear(code);
  await user.type(code, '123456');
  await tap('signIn');
  await has('signedIn');
});

test('no signal is not blamed on the code', async () => {
  render(<AccountScreen remote={fake} />);
  const code = await askForCode();
  fake.offline = true;
  await user.type(code, '123456');
  await tap('signIn');
  await has('noSignal');
  expect(screen.queryByText(say('codeWrong'))).toBeNull();
});

test('asks about sharing earlier receipts, naming how many', async () => {
  const [a, b] = [seed(), seed()];
  render(<AccountScreen remote={fake} />);
  await signInOnScreen();
  await has('shareText', { n: 2 });
  act(() => { seed(); }); // made private after signing in, so not part of the question
  expect(screen.getByText(say('shareText', { n: 2 }))).toBeTruthy();
  await tap('shareYes');
  expect(getState().lists.filter(l => l.shared).map(l => l.id).sort()).toEqual([a.id, b.id].sort());
  expect(screen.queryByText(say('shareTitle'))).toBeNull();
  await has('sharedEarlier');
});

test('warns before dropping another person\'s unsent receipts, and can back out', async () => {
  await signIn(fake, 'a@example.com', '123456');
  fake.expireSession();
  const unsent = seed();
  const save = vi.spyOn(fake, 'saveList');
  render(<AccountScreen remote={fake} />);
  await has('sessionOver');
  await signInOnScreen('b@example.com');
  await has('otherUnsentText');
  await tap('otherUnsentBack');
  await has('sessionOver');
  expect(await fake.userId()).toBeNull();
  expect(getState().lists.map(l => l.id)).toContain(unsent.id);

  await signInOnScreen('b@example.com');
  await has('otherUnsentText');
  await tap('otherUnsentGo');
  await has('signedIn');
  expect(getState()).toMatchObject({ accountId: 'b@example.com', lists: [] });
  expect(save).not.toHaveBeenCalled();
});

test('the warning about another person comes back after a reload', async () => {
  await signIn(fake, 'a@example.com', '123456');
  seed();
  await signIn(fake, 'b@example.com', '123456');
  render(<AccountScreen remote={fake} />);
  await has('otherUnsentText');
});

test('signing out with unsent receipts warns first', async () => {
  await signIn(fake, 'a@example.com', '123456');
  refuseLists();
  seed();
  render(<AccountScreen remote={fake} />);
  await tap('signOut');
  await has('signOutUnsent');
  await tap('cancel');
  expect(getState().lists).toHaveLength(1);
  await tap('signOut');
  await has('signOutUnsent');
  await tap('signOutAnyway');
  await screen.findByLabelText(say('email'));
  expect(getState()).toMatchObject({ accountId: null, lists: [] });
  expect(await fake.userId()).toBeNull();
});

test('when something was added while signing out, asks to sign in again', async () => {
  await signIn(fake, 'a@example.com', '123456');
  const leave = fake.signOut;
  vi.spyOn(fake, 'signOut').mockImplementationOnce(async () => { await leave(); seed(); });
  render(<AccountScreen remote={fake} />);
  await tap('signOut');
  await has('sessionOver');
  await signInOnScreen();
  await has('signedIn');
  await waitFor(() => expect(getState().lists).toMatchObject([{ dirty: false }]));
});

describe('with photos of stalls on the phone', () => {
  let disk: ReturnType<typeof memoryDisk>;
  beforeEach(async () => { await loadPhotos(disk = memoryDisk()); });
  afterEach(() => loadPhotos(memoryDisk()));
  const take = async (n: number) => { for (let i = 0; i < n; i++) await saveOwnPhoto(`stall ${i}`, jpeg()); };
  const signInA = () => signIn(fake, 'a@example.com', '123456');

  test('signing out says how many photos are lost, and needs a second tap', async () => {
    await signInA();
    await take(2);
    render(<AccountScreen remote={fake} />);
    await tap('signOut');
    await has('losePhotos', { n: 2 });
    expect(await fake.userId()).toBe('a@example.com');
    await tap('cancel');
    expect(getPhotos()).toHaveLength(2);
    await tap('signOut');
    await has('losePhotos', { n: 2 });
    await tap('signOutLosePhotos');
    await screen.findByLabelText(say('email'));
    expect(await fake.userId()).toBeNull();
    expect(getState().accountId).toBeNull();
    expect(getPhotos()).toEqual([]);
    expect(disk.rows.size).toBe(0);
  });

  test('signing out with photos and unsent receipts asks about both, one after the other', async () => {
    await signInA();
    await take(1);
    refuseLists();
    seed();
    render(<AccountScreen remote={fake} />);
    await tap('signOut');
    await has('losePhotos', { n: 1 });
    await tap('signOutLosePhotos');
    await has('signOutUnsent');
    expect(getPhotos()).toHaveLength(1); // so going back now loses nothing
    await tap('signOutAnyway');
    await screen.findByLabelText(say('email'));
    expect(getState()).toMatchObject({ accountId: null, lists: [] });
    expect(getPhotos()).toEqual([]);
  });

  test('deleting the account names the photos too, and deletes them', async () => {
    await signInA();
    await take(3);
    render(<AccountScreen remote={fake} />);
    await tap('deleteAccount');
    await has('losePhotos', { n: 3 });
    await tap('deleteYes');
    await has('deleted');
    await waitFor(() => expect(getPhotos()).toEqual([]));
  });

  test('a failed deletion of the account keeps the photos', async () => {
    await signInA();
    await take(1);
    vi.spyOn(fake, 'deleteAccount').mockRejectedValue(new Offline());
    render(<AccountScreen remote={fake} />);
    await tap('deleteAccount');
    await tap('deleteYes');
    await has('noSignal');
    expect(getPhotos()).toHaveLength(1);
  });

  test('another person signing in is asked first when only photos would be lost', async () => {
    await signInA();
    await take(1);
    fake.expireSession();
    render(<AccountScreen remote={fake} />);
    await signInOnScreen('b@example.com');
    await has('otherPhotosTitle');
    await has('otherPhotosText', { n: 1 });
    expect(screen.queryByText(say('otherUnsentText'))).toBeNull();
    await tap('otherUnsentBack');
    await has('sessionOver');
    expect(getPhotos()).toHaveLength(1);

    await signInOnScreen('b@example.com');
    await has('otherPhotosTitle');
    await tap('otherUnsentGo');
    await has('signedIn');
    expect(getState().accountId).toBe('b@example.com');
    expect(getPhotos()).toEqual([]);
  });

  test('another person signing in is told about unsent receipts and photos together', async () => {
    await signInA();
    await take(1);
    seed();
    fake.expireSession();
    render(<AccountScreen remote={fake} />);
    await signInOnScreen('b@example.com');
    await has('otherUnsentTitle');
    await has('otherUnsentText');
    await has('otherPhotosText', { n: 1 });
  });

  test('photos taken without an account are kept when signing in', async () => {
    await take(1);
    render(<AccountScreen remote={fake} />);
    await signInOnScreen();
    await has('signedIn');
    expect(getPhotos()).toHaveLength(1);
  });

  test('when the photos cannot be deleted, nobody is signed out and it can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await signInA();
    await take(1);
    update(s => ({ ...s, lists: [list({ finished: true })] })); // sent already
    vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('blocked'));
    render(<AccountScreen remote={fake} />);
    await tap('signOut');
    await has('losePhotos', { n: 1 });
    await tap('signOutLosePhotos');
    await has('tryAgain');
    expect(await fake.userId()).toBe('a@example.com');
    expect(getState()).toMatchObject({ accountId: 'a@example.com', lists: [{}] });
    await tap('signOutLosePhotos');
    await screen.findByLabelText(say('email'));
    expect(getPhotos()).toEqual([]);
  });

  test('when the photos cannot be deleted after the account is, it says so and offers to try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await signInA();
    await take(2);
    vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('blocked')).mockRejectedValueOnce(new Error('blocked'));
    render(<AccountScreen remote={fake} />);
    await tap('deleteAccount');
    await tap('deleteYes');
    expect((await screen.findByRole('alert')).textContent).toBe(say('photosLeft'));
    expect(screen.queryByText(say('deleted'))).toBeNull(); // it says the phone is cleared
    await tap('deletePhotos');
    await has('tryAgain');
    await has('photosLeft');
    await tap('deletePhotos');
    await has('deleted');
    expect(screen.queryByText(say('photosLeft'))).toBeNull();
    expect(disk.rows.size).toBe(0);
  });

  describe('that could not be read when the app opened', () => {
    const damaged = () => new Error('one is damaged');
    beforeEach(async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await signInA();
      await take(2);
      await loadPhotos(memoryDisk()); // as after closing the app
    });

    test('they are read again when signing out, which says how many are lost', async () => {
      vi.spyOn(disk, 'all').mockRejectedValueOnce(damaged());
      await loadPhotos(disk);
      render(<AccountScreen remote={fake} />);
      await tap('signOut');
      await has('losePhotos', { n: 2 });
      await tap('signOutLosePhotos');
      await screen.findByLabelText(say('email'));
      expect(disk.rows.size).toBe(0);
    });

    test('and still cannot be, signing out says some may stay, and deletes what it can', async () => {
      vi.spyOn(disk, 'all').mockRejectedValue(damaged());
      await loadPhotos(disk);
      render(<AccountScreen remote={fake} />);
      await tap('signOut');
      await has('photosUnknown');
      expect(await fake.userId()).toBe('a@example.com');
      await tap('signOutLosePhotos');
      await screen.findByLabelText(say('email'));
      expect(await fake.userId()).toBeNull();
      expect(disk.rows.size).toBe(0);
    });

    test('a phone that blocks its storage does not keep anyone signed in', async () => {
      vi.spyOn(disk, 'all').mockRejectedValue(damaged());
      vi.spyOn(disk, 'clear').mockRejectedValue(damaged());
      await loadPhotos(disk);
      render(<AccountScreen remote={fake} />);
      await tap('signOut');
      await tap('signOutLosePhotos');
      await screen.findByLabelText(say('email'));
      expect(getState().accountId).toBeNull();
    });

    test('another person signing in is asked first', async () => {
      vi.spyOn(disk, 'all').mockRejectedValue(damaged());
      await loadPhotos(disk);
      fake.expireSession();
      render(<AccountScreen remote={fake} />);
      await signInOnScreen('b@example.com');
      await has('otherUsedTitle');
      await has('photosUnknown');
      expect(disk.rows.size).toBe(2);
      await tap('otherUnsentGo');
      await has('signedIn');
      expect(getState().accountId).toBe('b@example.com');
      expect(disk.rows.size).toBe(0);
    });

    test('deleting the account says so before, and after if they may still be there', async () => {
      vi.spyOn(disk, 'all').mockRejectedValue(damaged());
      vi.spyOn(disk, 'clear').mockRejectedValueOnce(damaged());
      await loadPhotos(disk);
      render(<AccountScreen remote={fake} />);
      await tap('deleteAccount');
      await has('photosUnknown');
      await tap('deleteYes');
      await has('photosLeft');
      await tap('deletePhotos');
      await has('deleted');
      expect(disk.rows.size).toBe(0);
    });
  });
});

test('deleting the account says what stays, needs a second tap, then clears the phone', async () => {
  await signIn(fake, 'a@example.com', '123456');
  seed({ dirty: false });
  const remove = vi.spyOn(fake, 'deleteAccount');
  render(<AccountScreen remote={fake} />);
  await tap('deleteAccount');
  await has('deleteText');
  expect(remove).not.toHaveBeenCalled();
  await tap('deleteYes');
  await has('deleted');
  expect(remove).toHaveBeenCalledOnce();
  expect(getState()).toMatchObject({ accountId: null, lists: [] });
});

test('a failed deletion keeps everything on the phone', async () => {
  await signIn(fake, 'a@example.com', '123456');
  seed();
  vi.spyOn(fake, 'deleteAccount').mockRejectedValue(new Offline());
  render(<AccountScreen remote={fake} />);
  await tap('deleteAccount');
  await tap('deleteYes');
  await has('noSignal');
  expect(getState().lists).toHaveLength(1);
});

test.each(['made private', 'deleted'])('the account is not deleted while the server still shares a receipt %s here', async how => {
  await signIn(fake, 'a@example.com', '123456');
  const l = seed({ shared: true });
  await fake.saveList(l);
  refuseLists();
  vi.spyOn(fake, 'deleteList').mockRejectedValue(new Error('refused'));
  update(s => how === 'deleted'
    ? { ...s, lists: [], deletedListIds: [l.id] }
    : { ...s, lists: [{ ...l, shared: false, updatedAt: new Date().toISOString() }] });
  const remove = vi.spyOn(fake, 'deleteAccount');
  render(<AccountScreen remote={fake} />);
  await tap('deleteAccount');
  await tap('deleteYes');
  await has('deleteFailed');
  expect(remove).not.toHaveBeenCalled();
  expect(getState().accountId).toBe('a@example.com');
});

test('another refused list does not stop the account from being deleted', async () => {
  await signIn(fake, 'a@example.com', '123456');
  refuseLists();
  seed({ finished: false });
  render(<AccountScreen remote={fake} />);
  await tap('deleteAccount');
  await tap('deleteYes');
  await has('deleted');
});

test('signed-in people see their own points, title and place this month', async () => {
  const other = await fake.verifyCode('b@example.com', '123456');
  expect(other).toBe('b@example.com');
  await fake.saveList(receiptOf(3));
  await signIn(fake, 'a@example.com', '123456');
  render(<AccountScreen remote={fake} />);
  await has('pointsNone');
  await has('rankNew');
  await has('pointsNext', { rank: say('rankSpotter'), n: 10 });
  // Sending a receipt changes them without leaving the page.
  act(() => { update(s => ({ ...s, lists: [receiptOf(11)] })); });
  await act(async () => { await sync(fake); });
  await has('pointsMonth', { n: 11, place: 1, of: 2 });
  await has('rankSpotter');
  await has('pointsNext', { rank: say('rankSuki'), n: 39 });
  await has('pointsTotal', { n: 11 });
});

test('points wait for a signal, and visitors see none', async () => {
  const asked = vi.spyOn(fake, 'myPoints');
  render(<AccountScreen remote={fake} />);
  await screen.findByLabelText(say('email'));
  cleanup();
  expect(asked).not.toHaveBeenCalled();
  await signIn(fake, 'a@example.com', '123456');
  fake.offline = true;
  render(<AccountScreen remote={fake} />);
  await screen.findByRole('heading', { name: say('pointsTitle') });
  await has('noSignal');
});

test('the privacy notice says how to reach the owner', () => {
  render(<PrivacyScreen />);
  expect(screen.getByRole('link', { name: CONTACT }).getAttribute('href')).toBe(`mailto:${CONTACT}`);
});

test('the privacy notice says what happens to photos', () => {
  render(<PrivacyScreen />);
  const texts = (title: Key) => [...screen.getByRole('heading', { name: say(title) }).closest('section')!.querySelectorAll('p')].map(p => p.textContent);
  expect(texts('privacyPhoneTitle')).toContain(say('privacyPhotos'));
  const kept = texts('privacyKeptTitle');
  expect(kept[kept.indexOf(say('privacyStore')) + 1]).toBe(say('privacyStorePhoto'));
});

test('the owner page is hidden from everyone else', async () => {
  const queue = vi.spyOn(fake, 'ownerQueue');
  const asked = vi.spyOn(fake, 'isOwner');
  render(<OwnerScreen remote={fake} />);
  await has('ownerOnly');
  cleanup();
  await signIn(fake, 'a@example.com', '123456');
  render(<><AccountScreen remote={fake} /><OwnerScreen remote={fake} /></>);
  await has('ownerOnly');
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('link', { name: say('ownerTitle') })).toBeNull();
  expect(queue).not.toHaveBeenCalled();
  cleanup();
  await act(() => signIn(fake, 'owner@example.com', '123456'));
  render(<AccountScreen remote={fake} />);
  expect((await screen.findByRole('link', { name: say('ownerTitle') })).getAttribute('href')).toBe('#owner');
});

describe('the owner', () => {
  const row = (name: string) => screen.findByRole('group', { name });
  const press = async (name: string, key: Key) => user.click(within(await row(name)).getByRole('button', { name: say(key) }));
  const bigas = item({ names: { fil: 'Bigas' } });
  const lean = kind({ itemId: pork.id, names: { en: 'Lean' } });
  const newStall = stall({ label: 'Stal 9' });
  const bad = price({ itemId: pork.id, placeId: meatStall.id });

  beforeEach(async () => {
    fake = fakeRemote({ market, items: [pork], kinds: [], places: [meatStall], prices: [bad] });
    await signIn(fake, 'a@example.com', '123456');
    await fake.addItem(bigas, 'fil');
    await fake.addKind(lean);
    await fake.addPlace(newStall);
    await fake.reportPrice(bad.lineId);
    await signIn(fake, 'owner@example.com', '123456');
  });

  test('can rename in three languages', async () => {
    const rename = vi.spyOn(fake, 'ownerRename');
    render(<OwnerScreen remote={fake} />);
    await press('Bigas', 'rename');
    const form = within(await row('Bigas'));
    await user.type(form.getByLabelText('English'), 'Rice');
    await user.type(form.getByLabelText('Bisaya'), 'Bugas');
    await user.click(form.getByRole('button', { name: say('saveNames') }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Bigas' })).toBeNull());
    expect(rename).toHaveBeenCalledExactlyOnceWith('item', bigas.id, { en: 'Rice', fil: 'Bigas', ceb: 'Bugas' });
    expect(getState().catalog!.items.find(i => i.id === bigas.id)!.names.en).toBe('Rice');
  });

  test('sees a translation next to its language, even of an item checked before', async () => {
    await fake.ownerSetHidden('item', bigas.id, false);
    await fake.addNames('item', bigas.id, { ceb: 'Bugas' });
    render(<OwnerScreen remote={fake} />);
    expect(within(await row('Bugas / Bigas')).getByText('Filipino: Bigas. Bisaya: Bugas')).toBeTruthy();
    await press('Bugas / Bigas', 'accept');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Bugas / Bigas' })).toBeNull());
  });

  test('is asked for a name when all are blank', async () => {
    const rename = vi.spyOn(fake, 'ownerRename');
    render(<OwnerScreen remote={fake} />);
    await press('Bigas', 'rename');
    await user.clear(within(await row('Bigas')).getByLabelText('Filipino'));
    await press('Bigas', 'saveNames');
    await has('nameNeeded');
    expect(rename).not.toHaveBeenCalled();
  });

  test('can accept a new name unchanged', async () => {
    const set = vi.spyOn(fake, 'ownerSetHidden');
    render(<OwnerScreen remote={fake} />);
    await press('Pork: Lean', 'accept');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Pork: Lean' })).toBeNull());
    expect(set).toHaveBeenCalledExactlyOnceWith('kind', lean.id, false);
  });

  test('sees both names and how many prices move before merging', async () => {
    const seller = seed({ shared: true, lines: [line({ itemId: bigas.id, placeId: newStall.id, bought: 1, paid: 5000, ticked: true })] });
    await fake.saveList(seller);
    const merge = vi.spyOn(fake, 'ownerMerge');
    render(<OwnerScreen remote={fake} />);
    await press('Meat, Stal 9', 'merge');
    const form = within(await row('Meat, Stal 9'));
    await user.selectOptions(form.getByLabelText(say('mergeInto')), 'Meat, Stall 9');
    form.getByText(say('mergeText', { from: 'Meat, Stal 9', into: 'Meat, Stall 9', n: 1 }));
    expect(merge).not.toHaveBeenCalled();
    await user.click(form.getByRole('button', { name: say('mergeYes') }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Meat, Stal 9' })).toBeNull());
    expect(merge).toHaveBeenCalledExactlyOnceWith('place', newStall.id, meatStall.id);
  });

  test('can hide a name and show it again', async () => {
    const set = vi.spyOn(fake, 'ownerSetHidden');
    render(<OwnerScreen remote={fake} />);
    await press('Bigas', 'hide');
    await waitFor(async () => within(await row('Bigas')).getByRole('button', { name: say('restore') }));
    await press('Bigas', 'restore');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Bigas' })).toBeNull());
    expect(set.mock.calls).toEqual([['item', bigas.id, true], ['item', bigas.id, false]]);
  });

  test('can hide a reported price and undo it', async () => {
    const set = vi.spyOn(fake, 'ownerSetHidden');
    render(<OwnerScreen remote={fake} />);
    const name = 'Pork, Meat, Stall 9';
    await press(name, 'hide');
    await waitFor(async () => within(await row(name)).getByRole('button', { name: say('restore') }));
    expect(getState().catalog!.prices).toEqual([]);
    await press(name, 'restore');
    await waitFor(() => expect(screen.queryByRole('group', { name })).toBeNull());
    expect(set.mock.calls).toEqual([['price', bad.lineId, true], ['price', bad.lineId, false]]);
    expect(getState().catalog!.prices).toHaveLength(1);
  });
});
