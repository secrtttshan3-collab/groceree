import { photoFor } from '../../src/core/photos';
import { fitWithin } from '../../src/shrink';
import type { AppState, Photo } from '../../src/types';
import { stall, stateWith } from '../make';

const photo = (o: Partial<Photo>): Photo => ({ id: 'p', placeId: 's1', mine: true, at: '2026-12-20T00:00:00.000Z', jpeg: '', ...o });
const state = (o: Partial<AppState> = {}): AppState => ({
  ...stateWith([]),
  catalog: { market: { name: 'Market', lat: 10.3, lng: 123.9, sections: [] }, items: [], kinds: [], prices: [],
    places: [stall({ id: 's1' }), stall({ id: 's2' }), stall({ id: 'typo', mergedInto: 's1' })] },
  ...o,
});

test("the shopper's own photo comes before the store's", () => {
  const [own, store] = [photo({ id: 'own' }), photo({ id: 'store', mine: false, at: '2026-12-25' })];
  expect(photoFor(state(), [store, own], 's1')).toBe(own);
  expect(photoFor(state(), [store], 's1')).toBe(store);
});

test('when two stalls are merged, the newer own photo is used for both', () => {
  const [older, newer] = [photo({ id: 'older' }), photo({ id: 'newer', placeId: 'typo', at: '2026-12-21T00:00:00.000Z' })];
  for (const photos of [[older, newer], [newer, older]]) for (const place of ['s1', 'typo']) expect(photoFor(state(), photos, place)).toBe(newer);
});

test('a photo follows a place that got another id, and is not used for others', () => {
  const taken = photo({ placeId: 'made-here' });
  const s = state({ movedIds: { 'made-here': 'typo' } }); // the server's id, which was merged later
  for (const place of ['made-here', 'typo', 's1']) expect(photoFor(s, [taken], place)).toBe(taken);
  expect(photoFor(s, [taken], 's2')).toBeNull();
});

test('a picture is made to fit, but never larger or thinner than a pixel', () => {
  expect(fitWithin(3000, 4000, 800)).toEqual({ width: 600, height: 800 });
  expect(fitWithin(300, 200, 800)).toEqual({ width: 300, height: 200 });
  expect(fitWithin(5000, 1, 800)).toEqual({ width: 800, height: 1 });
});
