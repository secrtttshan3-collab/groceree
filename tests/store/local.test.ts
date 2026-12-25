// @vitest-environment jsdom
import { getState, reset, saveFailed, update } from '../../src/store/local';

afterEach(() => { vi.restoreAllMocks(); reset(); });

test('state survives a reload', async () => {
  update(s => ({ ...s, lang: 'ceb' }));
  vi.resetModules();
  expect((await import('../../src/store/local')).getState().lang).toBe('ceb');
});

test('unreadable saved data starts fresh instead of crashing', async () => {
  localStorage.setItem('searchmy', '{broken'); vi.resetModules();
  expect((await import('../../src/store/local')).getState().lists).toEqual([]);
});

test('full storage keeps working and reports it', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  update(s => ({ ...s, lang: 'fil' }));
  expect(getState().lang).toBe('fil');
  expect(saveFailed()).toBe(true);
});

test('a change saved by another tab is picked up', () => {
  localStorage.setItem('searchmy', JSON.stringify({ ...getState(), heldCount: 3 }));
  window.dispatchEvent(new StorageEvent('storage', { key: 'searchmy' }));
  expect(getState().heldCount).toBe(3);
});
