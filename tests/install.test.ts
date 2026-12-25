// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { App } from '../src/App';
import { en } from '../src/i18n/en';
import { browserKind } from '../src/install';
import { reset, update } from '../src/store/local';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IN_APP = {
  facebookAndroid: 'Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/443.0.0.23.229;]',
  facebookIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/16.6;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  messengerAndroid: 'Mozilla/5.0 (Linux; Android 12; CPH2269 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/118.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/435.0.0.10.111;]',
  messengerIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/430.0.0.30.110]',
  instagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0.34.111 (iPhone13,2; iOS 17_1; en_US; en; scale=3.00)',
  tiktokAndroid: 'Mozilla/5.0 (Linux; Android 11; RMX3231 Build/RP1A.201005.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.5481.153 Mobile Safari/537.36 trill_2023109040 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/31.9.4 BytedanceWebview/d8a21c6',
  tiktokIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_30.5.0 JsSdk/2.0 NetType/WIFI ByteLocale/en',
};

const as = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const withReceipt = () => update(s => ({ ...s, lists: [{ id: 'l1', date: '2026-12-25', shared: false, finished: true, lines: [], updatedAt: '', dirty: true }] }));
const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(() => { vi.restoreAllMocks(); reset(); location.hash = ''; });

test.each(Object.entries(IN_APP))('%s is an in-app browser', (_, ua) => expect(browserKind(ua, false)).toBe('inApp'));

test('other browsers', () => {
  expect(browserKind(IPHONE, false)).toBe('ios');
  expect(browserKind(ANDROID, false)).toBe('other');
  expect(browserKind(IPHONE, true)).toBe('installed');
});

test('a visitor with receipts reads "only on this phone" before the install steps', () => {
  as(IPHONE); withReceipt();
  render(createElement(App));
  expect(before(screen.getByText(en.onlyOnPhone), screen.getByText(en.iosShare))).toBe(true);
});

test('no receipt warning when signed in or without receipts', () => {
  as(IPHONE);
  render(createElement(App));
  expect(screen.queryByText(en.onlyOnPhone)).toBeNull();
  act(() => { withReceipt(); update(s => ({ ...s, accountId: 'a' })); });
  expect(screen.queryByText(en.onlyOnPhone)).toBeNull();
});

test('signed in, a receipt not yet on the server is mentioned before the install steps', () => {
  as(IPHONE); withReceipt(); update(s => ({ ...s, accountId: 'a' }));
  render(createElement(App));
  expect(before(screen.getByText(en.notSavedYet), screen.getByText(en.iosShare))).toBe(true);
  act(() => update(s => ({ ...s, lists: s.lists.map(l => ({ ...l, dirty: false })) })));
  expect(screen.queryByText(en.notSavedYet)).toBeNull();
});

test('an in-app browser shows how to open the normal browser', () => {
  as(IN_APP.facebookAndroid);
  render(createElement(App));
  expect(screen.getByText(en.inAppSteps)).toBeTruthy();
});

test('Android offers the install button once the browser allows it', async () => {
  as(ANDROID); withReceipt();
  render(createElement(App));
  expect(screen.queryByRole('button', { name: en.install })).toBeNull();
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn() });
  act(() => { window.dispatchEvent(event); });
  const button = screen.getByRole('button', { name: en.install });
  expect(before(screen.getByText(en.onlyOnPhone), button)).toBe(true);
  await userEvent.click(button);
  expect(event.prompt).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: en.install })).toBeNull();
});
