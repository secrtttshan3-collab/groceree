import { useRef, useState, type ReactNode } from 'react';
import { today } from '../core/dates';
import { itemLabel, resolve } from '../core/names';
import { isOdd, knownPrices, unitPrice, usual } from '../core/prices';
import { formatPesos, parseMoney, unitType } from '../core/units';
import { useT } from '../i18n';
import { getState, useCatalog, useStore } from '../store/local';
import type { Line, Unit } from '../types';
import { KindField, NumberField, readAmount, UnitField } from './LineFields';
import { PlacePicker } from './PlacePicker';

const EARLIEST = '1900-01-01'; // the server refuses older dates

export const perUnit = (l: Line): number | null => l.bought && l.paid ? unitPrice({ amount: l.bought, unit: l.unit, paid: l.paid }) : null;

/** "₱365 per kilo" */
export function usePerUnit() {
  const t = useT();
  return (centavos: number, unit: Unit) => t(`per_${unitType(unit)}`, { price: formatPesos(Math.round(centavos)) });
}

/** What was bought, for how much and where. */
export function BoughtFields({ line, onChange }: { line: Line; onChange: (part: Partial<Line>) => void }) {
  const t = useT();
  const priceText = usePerUnit();
  const price = perUnit(line);
  const pesos = line.paid === null ? '' : line.paid % 100 ? (line.paid / 100).toFixed(2) : String(line.paid / 100);
  return (
    <>
      <div className="actions">
        <NumberField label={t('boughtAmount')} bad={t('badAmount')} text={line.bought === null ? '' : String(line.bought)}
          read={readAmount} onChange={bought => onChange({ bought })} />
        <UnitField line={line} onChange={onChange} />
        <KindField line={line} onChange={onChange} />
        <NumberField label={t('paid')} bad={t('badMoney')} name={`paid-${line.id}`} text={pesos}
          read={parseMoney} optional onChange={paid => onChange({ paid })} />
      </div>
      {price !== null && <p>{priceText(price, line.unit)}</p>}
      <PlacePicker value={line.placeId} onPick={placeId => onChange({ placeId })} />
    </>
  );
}

interface SaveProps { lines: Line[]; date?: string; label: string; onSave: (date: string) => void; children: ReactNode }

/** Wraps the fields: asks for the date, then saves only when all is clear and any odd price is confirmed. */
export function SaveBought({ lines, date: before, label, onSave, children }: SaveProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const priceText = usePerUnit();
  const root = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(before ?? '');
  const [problem, setProblem] = useState<'unclear' | Odd[] | null>(null);
  const day = today();
  const date = picked || day;
  const badDate = date > day || date < EARLIEST;

  const findOdd = (): Odd[] => {
    const known = knownPrices(getState());
    return lines.flatMap(l => {
      const itemId = resolve(l.itemId, c.items);
      const item = c.items.find(i => i.id === itemId);
      const price = perUnit(l);
      if (!item || price === null) return [];
      const target = { itemId, kindId: l.kindId && resolve(l.kindId, c.kinds), unit: l.unit };
      const normal = usual(known.filter(p => p.lineId !== l.id), target, item.type, day);
      return normal !== null && isOdd(price, normal) ? [{ line: l, price, normal }] : [];
    });
  };
  const save = () => {
    const unclear = root.current!.querySelector<HTMLElement>('[data-unclear]');
    if (unclear) {
      setProblem('unclear');
      unclear.focus();
      return;
    }
    const odd = findOdd();
    if (odd.length) setProblem(odd);
    else onSave(date);
  };
  const fix = (odd: Odd[]) => {
    setProblem(null);
    root.current!.querySelector<HTMLElement>(`[name="paid-${odd[0].line.id}"]`)?.focus();
  };

  return (
    // Any change makes the question out of date.
    <div ref={root} onChange={() => setProblem(null)}>
      {children}
      <label>{t('boughtOn')}
        <input type="date" min={EARLIEST} max={day} value={date} data-unclear={badDate || undefined} aria-invalid={badDate}
          onChange={e => setPicked(e.target.value)} />
      </label>
      {badDate && <p role="alert">{t('badDate')}</p>}
      {problem === 'unclear' && <p role="alert" className="banner">{t('fixFirst')}</p>}
      {Array.isArray(problem) ? (
        <div className="banner">
          <div role="alert">
            <p>{t('isThatRight')}</p>
            <ul>
              {problem.map(({ line: l, price, normal }) => (
                <li key={l.id}>{t('oddPrice', { name: itemLabel(c, lang, l.itemId, l.kindId), price: priceText(price, l.unit), usual: priceText(normal, l.unit) })}</li>
              ))}
            </ul>
          </div>
          <div className="actions">
            <button type="button" onClick={() => onSave(date)}>{t('oddKeep')}</button>
            <button type="button" onClick={() => fix(problem)}>{t('oddFix')}</button>
          </div>
        </div>
      ) : <button type="button" className="wide" disabled={!lines.length} onClick={save}>{label}</button>}
    </div>
  );
}

interface Odd { line: Line; price: number; normal: number }
