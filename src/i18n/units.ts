import type { Unit } from '../types';
import type { Key } from './en';

export const UNITS: Unit[] = ['kg', 'g', 'guhit', 'L', 'mL', 'piece', 'dozen', 'bundle', 'pile', 'visit'];

const SEVERAL: Partial<Record<Unit, Key>> = { piece: 'unitPieces', bundle: 'unitBundles', pile: 'unitPiles', visit: 'unitVisits' };

/** "5 kg", "1 bundle", "2 bundles" */
export const amountText = (t: (key: Key) => string, amount: number, unit: Unit): string =>
  `${amount.toLocaleString('en-PH')} ${t((amount !== 1 && SEVERAL[unit]) || `unit_${unit}`)}`;
