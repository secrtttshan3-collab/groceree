import { formatPesos, parseAmount, parseMoney, toBase, unitsFor, unitType } from '../../src/core/units';
import dev from '../../src/store/devCatalog.json';
import type { ItemType, Unit } from '../../src/types';

test.each([[500, 'g', 'kilo', 0.5], [3, 'guhit', 'kilo', 0.3], [750, 'mL', 'litre', 0.75], [2, 'lapad', 'litre', 0.75], [2, 'dozen', 'piece', 24],
  [1, 'bundle', 'bundle', 1], [1, 'pile', 'pile', 1], [1, 'visit', 'visit', 1]] as const)('%s %s', (n, u, type, amount) => {
  const b = toBase(n, u); expect(b.type).toBe(type); expect(b.amount).toBeCloseTo(amount);
  expect(unitType(u)).toBe(type);
});
test.each([['438', 43800], ['₱438', 43800], ['1,250.50', 125050], [' 38 ', 3800], ['0.5', 50], ['1,000,000', 100000000]])('money %s', (s, c) => expect(parseMoney(s)).toBe(c));
test.each(['', '0', '-5', 'abc', '1,5', '0,500', '01,000', '12.345', '1000001'])('refuses money %s', s => expect(parseMoney(s)).toBeNull());
test.each([['2', 2], [' 0.25 ', 0.25], ['1,000', 1000]] as const)('amount %s', (s, n) => expect(parseAmount(s)).toBe(n));
test.each(['', '0', '-1', '1,2', '0,500', '01,000', 'x', '9'.repeat(400)])('refuses amount %s', s => expect(parseAmount(s)).toBeNull());
test('formats pesos', () => { expect(formatPesos(124000)).toBe('₱1,240'); expect(formatPesos(3850)).toBe('₱38.50'); });

describe('units to choose from', () => {
  test('a service is not sold by the kilo, nor food by the visit', () => {
    expect(unitsFor('service', 'visit')).toEqual(['visit']);
    expect(unitsFor('fresh', 'kg')).toEqual(['kg', 'g', 'guhit', 'piece', 'dozen', 'bundle', 'pile']);
    expect(unitsFor('packaged', 'piece')).toEqual(['kg', 'g', 'guhit', 'L', 'mL', 'lapad', 'piece', 'dozen', 'bundle']);
  });
  test('the usual way to sell it is always there, like laundry by the kilo', () => {
    expect(unitsFor('service', 'kg')).toEqual(['kg', 'g', 'guhit', 'visit']);
    for (const i of dev.items) expect(unitsFor(i.type as ItemType, i.usualUnit as Unit)).toContain(i.usualUnit);
  });
});
