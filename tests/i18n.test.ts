import html from '../index.html?raw';
import { ceb } from '../src/i18n/ceb';
import { en } from '../src/i18n/en';
import { fil } from '../src/i18n/fil';
import { detectLang, t, type Key } from '../src/i18n';

test('picks the phone language, else English', () => {
  expect(detectLang(['fil-PH', 'en'])).toBe('fil');
  expect(detectLang(['tl'])).toBe('fil');
  expect(detectLang(['ceb-PH'])).toBe('ceb');
  expect(detectLang(['fr-FR'])).toBe('en');
});

test('every language has every phrase, with the same blanks', () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const other of [fil, ceb]) for (const k of Object.keys(en) as Key[]) {
    expect(other[k].trim()).not.toBe('');
    expect(blanks(other[k])).toEqual(blanks(en[k]));
  }
});

test('link previews carry the pitch', () => {
  expect(html.split(`content="${en.pitch} ${en.pitchMore}"`)).toHaveLength(3); // description and og:description
});

test('t gives the phrase in the chosen language', () => {
  expect(t('fil', 'tabList')).toBe(fil.tabList);
});
