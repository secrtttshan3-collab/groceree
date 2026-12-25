// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { en } from '../src/i18n/en';
import { fil } from '../src/i18n/fil';
import { fakeRemote } from '../src/store/fakeRemote';
import { reset, update } from '../src/store/local';
import { signIn } from '../src/store/sync';
import { line, list } from './make';

afterEach(() => { vi.restoreAllMocks(); reset(); location.hash = ''; });

test('switching language changes the words and <html lang>', async () => {
  render(<App remote={fakeRemote()} />);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: en.language }), 'Filipino');
  expect(screen.getByRole('link', { name: fil.tabReceipts })).toBeTruthy();
  expect(document.documentElement.lang).toBe('fil');
});

test('a new visitor reads what the app is for, until something is on a list', () => {
  update(s => ({ ...s, lang: 'en' }));
  render(<App remote={fakeRemote()} />);
  expect(screen.getByText(en.pitch)).toBeTruthy();
  act(() => update(s => ({ ...s, lists: [list({ lines: [line()] })] })));
  expect(screen.queryByText(en.pitch)).toBeNull();
  expect(screen.queryByText(en.pitchMore)).toBeNull();
  act(() => update(s => ({ ...s, lists: [list({ finished: true, lines: [line()] })] }))); // a receipt, and nothing on the list
  expect(screen.getByRole('heading', { level: 1, name: en.promise })).toBeTruthy();
});

test('warns when the phone cannot save', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  render(<App remote={fakeRemote()} />);
  expect(screen.queryByRole('alert')).toBeNull();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: en.language }), 'Bisaya');
  expect(screen.getByRole('alert')).toBeTruthy();
});

test('the account, privacy and owner pages can be reached', async () => {
  const remote = fakeRemote();
  await signIn(remote, 'owner@example.com', '123456');
  update(s => ({ ...s, lang: 'en' }));
  render(<App remote={remote} />);
  const title = (name: string) => screen.findByRole('heading', { level: 1, name });
  await userEvent.click(screen.getByRole('link', { name: en.account }));
  await title(en.account);
  await userEvent.click(await screen.findByRole('link', { name: en.ownerTitle }));
  await title(en.ownerTitle);
  expect(await screen.findByRole('heading', { name: en.reportedPrices })).toBeTruthy();
  await userEvent.click(screen.getByRole('link', { name: en.account }));
  await userEvent.click(await screen.findByRole('link', { name: en.privacyLink }));
  await title(en.privacyTitle);
  expect(screen.getByText(en.privacyLocation)).toBeTruthy();
});
