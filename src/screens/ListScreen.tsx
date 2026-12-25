import { useId, useState } from 'react';
import { ItemPicker } from '../components/ItemPicker';
import { itemLabel, nameOf, placeLabel, resolve } from '../core/names';
import { openList } from '../core/receipts';
import { parseAmount } from '../core/units';
import { useT } from '../i18n';
import { UNITS } from '../i18n/units';
import { updateOpenList, useCatalog, useStore } from '../store/local';
import type { Line, Unit } from '../types';

const TOO_MUCH = 1e9; // the server refuses it

export function ListScreen() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const { lines } = openList(useStore(s => s));
  const c = useCatalog();
  const [added, setAdded] = useState('');

  const add = (itemId: string, kindId: string | null) => {
    updateOpenList(l => ({ ...l, lines: [...l.lines, {
      id: crypto.randomUUID(), itemId, kindId, wanted: 1, unit: c.items.find(i => i.id === itemId)?.usualUnit ?? 'kg',
      bought: null, paid: null, placeId: null, ticked: false,
    }] }));
    setAdded(itemLabel(c, lang, itemId, kindId));
  };

  return (
    <>
      <ItemPicker onPick={add} />
      <p role="status">{added && t('itemAdded', { name: added })}</p>
      {lines.length === 0 ? <p>{t('emptyList')}</p> : (
        <>
          <ul className="plain">{lines.map(l => <ListLine key={l.id} line={l} />)}</ul>
          <a className="button wide" href="#trips">{t('seeTrips')}</a>
        </>
      )}
    </>
  );
}

function ListLine({ line }: { line: Line }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const itemId = resolve(line.itemId, c.items);
  const kindId = line.kindId && resolve(line.kindId, c.kinds);
  const kinds = c.kinds.filter(k => resolve(k.itemId, c.items) === itemId && !k.mergedInto && (!k.hidden || k.id === kindId));
  const change = (part: Partial<Line>) =>
    updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === line.id ? { ...x, ...part } : x) }));

  return (
    <li>
      <fieldset>
        <legend>{itemLabel(c, lang, itemId, null)}</legend>
        <div className="actions">
          <Amount value={line.wanted} onChange={wanted => change({ wanted })} />
          <label className="field">{t('unit')}
            <select value={line.unit} onChange={e => change({ unit: e.target.value as Unit })}>
              {UNITS.map(u => <option key={u} value={u}>{t(`unit_${u}`)}</option>)}
            </select>
          </label>
          {kinds.length > 0 && (
            <label className="field">{t('kind')}
              <select value={kindId ?? ''} onChange={e => change({ kindId: e.target.value || null })}>
                <option value="">{t('anyKind')}</option>
                {kinds.map(k => <option key={k.id} value={k.id}>{nameOf(k.names, lang)}</option>)}
              </select>
            </label>
          )}
          <button type="button" onClick={() => updateOpenList(l => ({ ...l, lines: l.lines.filter(x => x.id !== line.id) }))}>{t('remove')}</button>
        </div>
        {line.placeId && <p>{t('buyAt', { place: placeLabel(c.places, line.placeId) })}</p>}
      </fieldset>
    </li>
  );
}

/** Saves each clear amount as it is typed, and complains only once the shopper has moved on. */
function Amount({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const t = useT();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const read = (text: string) => { const n = parseAmount(text); return n !== null && n < TOO_MUCH ? n : null; };
  const isBad = left && draft !== null;
  return (
    <div className="field">
      <label htmlFor={id}>{t('howMuch')}</label>
      <input id={id} inputMode="decimal" autoComplete="off" size={6} value={draft ?? String(value)}
        aria-invalid={isBad} aria-describedby={isBad ? `${id}-bad` : undefined}
        onChange={e => {
          setDraft(e.target.value);
          setLeft(false);
          const n = read(e.target.value);
          if (n !== null) onChange(n);
        }}
        onBlur={() => {
          setLeft(true);
          if (draft !== null && read(draft) !== null) setDraft(null);
        }} />
      {isBad && <span role="alert" id={`${id}-bad`}>{t('badAmount')}</span>}
    </div>
  );
}
