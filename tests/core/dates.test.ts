import { daysBetween, today, weekStart } from '../../src/core/dates';

test('early morning in Manila is already today', () => expect(today(new Date('2026-12-24T23:00:00Z'))).toBe('2026-12-25'));
test('counts days and finds Monday', () => {
  expect(daysBetween('2026-12-18', '2026-12-25')).toBe(7);
  expect(weekStart('2026-12-25')).toBe('2026-12-21');
  expect(weekStart('2026-12-27')).toBe('2026-12-21');
  expect(weekStart('2026-12-21')).toBe('2026-12-21');
  expect(weekStart('2027-01-01')).toBe('2026-12-28');
});
