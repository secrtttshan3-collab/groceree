import { useRef, useState, type ReactNode } from 'react';
import { today } from '../core/dates';
import { itemLabel, placeLabel, resolve } from '../core/names';
import { isOdd, knownPrices, unitPrice, usual } from '../core/prices';
import { formatPesos, parseMoney, pesosText, unitType } from '../core/units';
import { useT } from '../i18n';
import { getState, useCatalog, useStore } from '../store/local';
import type { Line, Unit } from '../types';
import { KindField, NumberField, readAmount, UnitField } from './LineFields';
import { Money } from './Money';
import { PlacePicker } from './PlacePicker';

const EARLIEST = '1900-01-01'; // the server refuses older dates

export const perUnit = (l: Line): number | null => l.bought && l.paid ? unitPrice({ amount: l.bought, unit: l.unit, paid: l.paid }) : null;

/** "₱365 per kilo" */
export function usePerUnit() {
  const t = useT();
  return (centavos: number, unit: Unit) => t(`per_${unitType(unit)}`, { price: formatPesos(Math.round(centavos)) });
}

/** What was bought, for how much and where. The amount stays beside the price, because the shared price is one divided by the other. */
export function BoughtFields({ line, onChange }: { line: Line; onChange: (part: Partial<Line>) => void }) {
  const t = useT();
  const c = useCatalog();
  const priceText = usePerUnit();
  const price = perUnit(line);
  const isKnown = line.placeId !== null && c.places.some(p => p.id === resolve(line.placeId!, c.places));
  const [isOpen] = useState(!isKnown); // only at first: after that the shopper opens and closes it
  const [wasOpened, setWasOpened] = useState(false);
  return (
    <>
      <div className="pay">
        <NumberField label={t('paid')} bad={t('badMoney')} name={`paid-${line.id}`} text={pesosText(line.paid)}
          read={parseMoney} optional onChange={paid => onChange({ paid })} />
        <NumberField label={t('boughtAmount')} bad={t('badAmount')} text={line.bought === null ? '' : String(line.bought)}
          read={readAmount} onChange={bought => onChange({ bought })} />
        <UnitField line={line} onChange={onChange} />
      </div>
      {price !== null && <p><strong className="tag"><Money>{priceText(price, line.unit)}</Money></strong></p>}
      {/* Not folded away: "pork" for ₱380 tells others little without the cut. */}
      <KindField line={line} none="kindNotSaid" onChange={onChange} />
      <details className="more" open={isOpen} onToggle={() => setWasOpened(true)}>
        <summary>
          {isKnown && <span>{placeLabel(c.places, line.placeId!)}</span>}
          <strong>{t('changeDetails')}</strong>
        </summary>
        {/* It lists every stall, so one for each thing bought would make typing slow. */}
        {(isOpen || wasOpened || !isKnown) && <PlacePicker value={line.placeId} onPick={placeId => onChange({ placeId })} />}
      </details>
    </>
  );
}

interface SaveProps {
  lines: Line[];
  date: string;
  onDate: (text: string) => void; // '' when cleared
  label: string;
  onSave: () => void;
  children: ReactNode;
}

/** Unfolds what is around it first, or it could not take the focus. */
function show(el: HTMLElement | null | undefined): void {
  for (let d = el?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  el?.focus();
}

/** Wraps the fields: asks for the date, then saves only when all is clear and any odd price is confirmed. */
export function SaveBought({ lines, date, onDate, label, onSave, children }: SaveProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const signedIn = useStore(s => s.accountId !== null);
  const c = useCatalog();
  const priceText = usePerUnit();
  const root = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<'unclear' | 'odd' | null>(null);
  const day = today();
  const badDate = date > day || date < EARLIEST;

  const findOdd = (): Odd[] => {
    // Without these lines themselves: a wrong price saved before must not stand in for the shared one at that place.
    const s = getState();
    const ids = new Set(lines.map(l => l.id));
    const known = knownPrices({
      ...s, catalog: { ...s.catalog!, prices: s.catalog!.prices.filter(p => !ids.has(p.lineId)) },
      lists: s.lists.map(l => ({ ...l, lines: l.lines.filter(x => !ids.has(x.id)) })),
    });
    return lines.flatMap(l => {
      const itemId = resolve(l.itemId, c.items);
      const item = c.items.find(i => i.id === itemId);
      const price = perUnit(l);
      if (!item || price === null) return [];
      const target = { itemId, kindId: l.kindId && resolve(l.kindId, c.kinds), unit: l.unit };
      const normal = usual(known, target, item.type, day);
      return normal !== null && isOdd(price, normal) ? [{ line: l, price, normal }] : [];
    });
  };
  const odd = problem === 'odd' ? findOdd() : []; // looked up again, because a line may have been removed since
  const save = (isConfirmed: boolean) => {
    const unclear = root.current!.querySelector<HTMLElement>('[data-unclear]');
    if (unclear) {
      setProblem('unclear');
      show(unclear);
      return;
    }
    if (!isConfirmed && findOdd().length) setProblem('odd');
    else onSave();
  };
  const fix = () => {
    setProblem(null);
    show(root.current!.querySelector<HTMLElement>(`[name="paid-${odd[0].line.id}"]`));
  };

  return (
    // Any change makes the question out of date.
    <div ref={root} onChange={() => setProblem(null)}>
      {children}
      <label>{t('boughtOn')}
        <input type="date" min={EARLIEST} max={day} value={date} data-unclear={badDate || undefined} aria-invalid={badDate}
          onChange={e => onDate(e.target.value)} />
      </label>
      {badDate && <p role="alert">{t('badDate')}</p>}
      {problem === 'unclear' && <p role="alert" className="banner">{t('fixFirst')}</p>}
      {odd.length > 0 ? (
        <div className="banner">
          <div role="alert">
            <p>{t('isThatRight')}</p>
            <ul>
              {odd.map(({ line: l, price, normal }) => (
                <li key={l.id}>{t('oddPrice', { name: itemLabel(c, lang, l.itemId, l.kindId), price: priceText(price, l.unit), usual: priceText(normal, l.unit) })}</li>
              ))}
            </ul>
            {signedIn && <p>{t('oddWaits')}</p>}
          </div>
          <div className="actions">
            <button type="button" onClick={() => save(true)}>{t('oddKeep')}</button>
            <button type="button" onClick={fix}>{t('oddFix')}</button>
          </div>
        </div>
      ) : <button type="button" className="wide primary" disabled={!lines.length} onClick={() => save(false)}>{label}</button>}
    </div>
  );
}

interface Odd { line: Line; price: number; normal: number }
