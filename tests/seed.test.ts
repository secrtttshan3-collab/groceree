import cat from '../src/store/devCatalog.json';

test('starter list is complete', () => {
  expect(cat.items.length).toBeGreaterThanOrEqual(95);
  for (const i of cat.items) expect([i.names.en, i.names.fil, i.names.ceb].every(Boolean)).toBe(true);
  expect(new Set(cat.items.map(i => i.names.en!.toLowerCase())).size).toBe(cat.items.length);
});

test('ids are unique UUIDs and every reference exists', () => {
  const ids = [...cat.items, ...cat.kinds, ...cat.places].map(x => x.id).concat(cat.prices.map(p => p.lineId));
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  for (const k of cat.kinds) expect(cat.items.some(i => i.id === k.itemId)).toBe(true);
  for (const p of cat.prices) {
    expect(cat.items.some(i => i.id === p.itemId)).toBe(true);
    expect(p.kindId === null || cat.kinds.some(k => k.id === p.kindId && k.itemId === p.itemId)).toBe(true);
    expect(cat.places.some(s => s.id === p.placeId)).toBe(true);
    expect(Number.isInteger(p.paid) && p.paid > 0 && Number.isInteger(p.daysAgo) && p.daysAgo >= 0).toBe(true);
  }
});

test('dev market has 6 stalls, 3 shops and about 40 prices, one per item, kind and place', () => {
  expect(cat.market).toMatchObject({ name: 'Test Public Market', sections: ['Meat', 'Fish', 'Vegetables', 'Dry goods'] });
  expect(cat.places.filter(p => p.type === 'stall')).toHaveLength(6);
  expect(cat.places.filter(p => p.type === 'shop')).toHaveLength(3);
  expect(cat.prices.length).toBeGreaterThanOrEqual(38);
  expect(new Set(cat.prices.map(p => `${p.itemId} ${p.kindId} ${p.placeId}`)).size).toBe(cat.prices.length);
});
