import { useId, useState } from 'react';
import { nameOf, resolve } from '../core/names';
import { parseAmount, unitsFor } from '../core/units';
import { useT, type Key } from '../i18n';
import { UNITS } from '../i18n/units';
import { useCatalog, useStore } from '../store/local';
import type { Line, Unit } from '../types';

const TOO_MUCH = 1e9; // the server refuses it

export const readAmount = (text: string): number | null => {
  const n = parseAmount(text);
  return n !== null && n < TOO_MUCH ? n : null;
};

interface NumberProps {
  label: string;
  bad: string; // what to say when it is unclear
  text: string; // the saved value
  read: (text: string) => number | null;
  onChange: (n: number | null) => void; // null while blank or unclear
  optional?: boolean;
  name?: string;
}

/** Reports each change as it is typed, and complains only once the shopper has moved on. SaveBought looks for data-unclear. */
export function NumberField({ label, bad, text, read, onChange, optional = false, name }: NumberProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const shown = draft ?? text;
  const isUnclear = read(shown) === null && !(optional && !shown.trim());
  const isBad = left && isUnclear;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} inputMode="decimal" autoComplete="off" size={6} value={shown} data-unclear={isUnclear || undefined}
        aria-invalid={isBad} aria-describedby={isBad ? `${id}-bad` : undefined}
        onChange={e => {
          setDraft(e.target.value);
          setLeft(false);
          onChange(read(e.target.value));
        }}
        onBlur={() => {
          setLeft(true);
          if (!isUnclear) setDraft(null);
        }} />
      {isBad && <span role="alert" id={`${id}-bad`}>{bad}</span>}
    </div>
  );
}

export function UnitField({ line, onChange }: { line: Pick<Line, 'itemId' | 'unit'>; onChange: (part: Pick<Line, 'unit'>) => void }) {
  const t = useT();
  const c = useCatalog();
  const itemId = resolve(line.itemId, c.items);
  const item = c.items.find(i => i.id === itemId);
  const units = item ? unitsFor(item.type, item.usualUnit) : UNITS;
  return (
    <label className="field">{t('unit')}
      <select value={line.unit} onChange={e => onChange({ unit: e.target.value as Unit })}>
        {UNITS.filter(u => units.includes(u) || u === line.unit).map(u => <option key={u} value={u}>{t(`unit_${u}`)}</option>)}
      </select>
    </label>
  );
}

interface KindProps { line: Pick<Line, 'itemId' | 'kindId'>; none?: Key; onChange: (part: Pick<Line, 'kindId'>) => void }

export function KindField({ line, none = 'anyKind', onChange }: KindProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const itemId = resolve(line.itemId, c.items);
  const kindId = line.kindId && resolve(line.kindId, c.kinds);
  const kinds = c.kinds.filter(k => resolve(k.itemId, c.items) === itemId && !k.mergedInto && (!k.hidden || k.id === kindId));
  if (!kinds.length) return null;
  return (
    <label className="field">{t('kind')}
      <select value={kindId ?? ''} onChange={e => onChange({ kindId: e.target.value || null })}>
        <option value="">{t(none)}</option>
        {kinds.map(k => <option key={k.id} value={k.id}>{nameOf(k.names, lang)}</option>)}
      </select>
    </label>
  );
}
