// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { fil } from '../src/i18n/fil';
import { fakeRemote } from '../src/store/fakeRemote';
import { reset } from '../src/store/local';

afterEach(() => { vi.restoreAllMocks(); reset(); location.hash = ''; });

test('switching language changes the words and <html lang>', async () => {
  render(<App remote={fakeRemote()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Filipino' }));
  expect(screen.getByRole('link', { name: fil.tabReceipts })).toBeTruthy();
  expect(document.documentElement.lang).toBe('fil');
});

test('warns when the phone cannot save', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  render(<App remote={fakeRemote()} />);
  expect(screen.queryByRole('alert')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Bisaya' }));
  expect(screen.getByRole('alert')).toBeTruthy();
});
