import type { ItemType, Unit, UnitType } from '../types';

const BASE: Record<Unit, [UnitType, number]> = {
  kg: ['kilo', 1], g: ['kilo', 0.001], guhit: ['kilo', 0.1], // a guhit is 100 g
  L: ['litre', 1], mL: ['litre', 0.001], lapad: ['litre', 0.375], // a lapad is a 375 mL flat bottle
  piece: ['piece', 1], dozen: ['piece', 12],
  bundle: ['bundle', 1], pile: ['pile', 1], visit: ['visit', 1],
};

export const unitType = (unit: Unit): UnitType => BASE[unit][0];

const SOLD_BY: Record<ItemType, UnitType[]> = { fresh: ['kilo', 'piece', 'bundle', 'pile'], packaged: ['kilo', 'litre', 'piece', 'bundle'], service: ['visit'] };

/** The units that make sense for an item: garlic is not sold by the visit. */
export const unitsFor = (type: ItemType, usual: Unit): Unit[] =>
  (Object.keys(BASE) as Unit[]).filter(u => SOLD_BY[type].includes(unitType(u)) || unitType(u) === unitType(usual));

/** One bundle or pile can be bigger than the next, so their prices compare only roughly. */
export const sizeVaries = (unit: Unit): boolean => ['bundle', 'pile'].includes(unitType(unit));

export const toBase = (amount: number, unit: Unit) => ({ type: unitType(unit), amount: amount * BASE[unit][1] });

// Digits, with commas only as correct thousands separators.
const NUMBER = /^(\d+|[1-9]\d{0,2}(,\d{3})+)(\.\d+)?$/;

export function parseAmount(text: string): number | null {
  const s = text.trim();
  const n = NUMBER.test(s) ? Number(s.replaceAll(',', '')) : 0;
  return n > 0 && Number.isFinite(n) ? n : null;
}

/** Centavos, or null if unclear. Up to ₱1,000,000. */
export function parseMoney(text: string): number | null {
  const s = text.trim().replace(/^₱\s*/, '');
  if (/\.\d{3}/.test(s)) return null;
  const pesos = parseAmount(s);
  return pesos !== null && pesos <= 1_000_000 && pesos >= 0.01 ? Math.round(pesos * 100) : null;
}

/** As typed in a price box: "438" or "438.50" */
export const pesosText = (centavos: number | null): string => centavos === null ? '' : centavos % 100 ? (centavos / 100).toFixed(2) : String(centavos / 100);

export function formatPesos(centavos: number): string {
  const digits = centavos % 100 ? 2 : 0;
  return '₱' + (centavos / 100).toLocaleString('en-PH', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
