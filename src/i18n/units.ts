import { daysBetween } from '../core/dates';
import { formatPesos, sizeVaries } from '../core/units';
import type { Lang, Price, Unit } from '../types';
import type { Key } from './en';

type T = (key: Key, vars?: Record<string, string | number>) => string;

export const UNITS: Unit[] = ['kg', 'g', 'guhit', 'L', 'mL', 'lapad', 'piece', 'dozen', 'bundle', 'pile', 'visit'];

const SEVERAL: Partial<Record<Unit, Key>> = { piece: 'unitPieces', bundle: 'unitBundles', pile: 'unitPiles', visit: 'unitVisits' };

/** "5 kg", "1 bundle", "2 bundles" */
export const amountText = (t: T, amount: number, unit: Unit): string =>
  `${amount.toLocaleString('en-PH')} ${t((amount !== 1 && SEVERAL[unit]) || `unit_${unit}`)}`;

/** "about 300 m" */
export function distanceText(t: T, metres: number): string {
  const rounded = Math.round(metres / 10) * 10;
  return rounded < 1000 ? t('aboutMetres', { n: rounded }) : t('aboutKm', { n: (metres / 1000).toFixed(1) });
}

/** "bought yesterday", or "posted by the store yesterday" */
export function ageText(t: T, p: Pick<Price, 'date' | 'byStore'>, today: string): string {
  const days = daysBetween(p.date, today);
  const [now, yesterday, before] = p.byStore
    ? ['postedToday', 'postedYesterday', 'postedDaysAgo'] as const : ['boughtToday', 'boughtYesterday', 'boughtDaysAgo'] as const;
  return days < 1 ? t(now) : days === 1 ? t(yesterday) : t(before, { n: days });
}

/** "₱240 for 5 kg" */
export function sizeText(t: T, p: Price): string {
  const text = t('priceFor', { paid: formatPesos(p.paid), amount: amountText(t, p.amount, p.unit) });
  return sizeVaries(p.unit) ? `${text}, ${t('sizesVary')}` : text;
}

/** "25 Dec 2026" */
export const dateText = (date: string, lang: Lang): string =>
  new Date(date).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
