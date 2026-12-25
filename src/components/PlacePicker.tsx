import { useMemo, useRef, useState } from 'react';
import { placeLabel, plain, resolve, similar } from '../core/names';
import { useT } from '../i18n';
import { update, useCatalog, useStore } from '../store/local';
import type { Place } from '../types';

const RECENT = 5;
const digits = (s: string) => s.match(/\d+/g)?.join() ?? '';

export function PlacePicker({ value, onPick }: { value: string | null; onPick: (placeId: string | null) => void }) {
  const t = useT();
  const c = useCatalog();
  const lists = useStore(s => s.lists);
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLSelectElement>(null);

  const now = value && resolve(value, c.places);
  const places = c.places.filter(p => !p.mergedInto && (!p.hidden || p.id === now));
  const isUnknown = !!now && !places.some(p => p.id === now);
  // This errand's places first, then those on the newest receipts.
  const recent = useMemo(() => {
    const used = [...lists].sort((a, b) => Number(a.finished) - Number(b.finished) || b.date.localeCompare(a.date))
      .flatMap(l => l.lines.flatMap(x => x.placeId ? [resolve(x.placeId, c.places)] : []));
    return [...new Set(used)].flatMap(id => c.places.find(p => p.id === id && !p.hidden) ?? []).slice(0, RECENT);
  }, [lists, c]);
  const rest = places.filter(p => !recent.includes(p));
  const sections = [...new Set(rest.flatMap(p => p.type === 'stall' ? [p.section ?? ''] : []))];
  const options = (title: string, rows: Place[]) => rows.length > 0 && (
    <optgroup key={title} label={title}>
      {rows.map(p => <option key={p.id} value={p.id}>{placeLabel(c.places, p.id)}</option>)}
    </optgroup>
  );
  const byLabel = (a: Place, b: Place) => a.label.localeCompare(b.label, undefined, { numeric: true });
  const pick = (id: string) => {
    onPick(id);
    setAdding(false);
    box.current?.focus();
  };

  return (
    <>
      <div className="actions">
        <label className="field">{t('place')}
          {/* data-unclear: SaveBought must not save an id the server would refuse. */}
          <select ref={box} value={now ?? ''} data-unclear={isUnknown || undefined} onChange={e => onPick(e.target.value || null)}>
            {isUnknown && <option value={now}>{t('placeUnknown')}</option>}
            <option value="">{t('placeNone')}</option>
            {options(t('recentPlaces'), recent)}
            {sections.map(s => options(s, rest.filter(p => p.type === 'stall' && (p.section ?? '') === s).sort(byLabel)))}
            {options(t('shops'), rest.filter(p => p.type === 'shop').sort(byLabel))}
          </select>
        </label>
        <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>{t('newStall')}</button>
      </div>
      {adding && <NewStall places={places} sections={c.market.sections} onPick={pick} />}
    </>
  );
}

function NewStall({ places, sections, onPick }: { places: Place[]; sections: string[]; onPick: (placeId: string) => void }) {
  const t = useT();
  const [section, setSection] = useState('');
  const [name, setName] = useState('');
  const label = name.trim().replace(/\s+/g, ' ');

  const bare = (s: string) => plain(s).replaceAll(' ', ''); // the server ignores spaces too
  const stalls = places.filter(p => p.type === 'stall' && p.section === section);
  const close = similar(bare(label), stalls.map(p => ({ id: p.id, texts: [bare(p.label)] })));
  // "Stall 8" and "Stall 9" are one letter apart but never the same stall.
  const alike = stalls.filter(p => close.includes(p.id) && (!digits(label) || !digits(p.label) || digits(p.label) === digits(label)));
  const exists = alike.some(p => bare(p.label) === bare(label));

  const add = () => {
    const stall: Place = { id: crypto.randomUUID(), type: 'stall', label, section, lat: null, lng: null, mergedInto: null, hidden: false };
    update(s => ({ ...s, newPlaces: [...s.newPlaces, stall] }));
    onPick(stall.id);
  };

  return (
    <fieldset>
      <legend>{t('newStall')}</legend>
      <label>{t('section')}
        <select value={section} onChange={e => setSection(e.target.value)}>
          <option value="">{t('choose')}</option>
          {sections.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <label>{t('placeName')}
        <input type="text" autoComplete="off" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
      </label>
      {alike.length > 0 && (
        <>
          <p>{t('didYouMean')}</p>
          <ul className="plain">
            {alike.map(p => <li key={p.id}><button type="button" className="wide" onClick={() => onPick(p.id)}>{placeLabel(places, p.id)}</button></li>)}
          </ul>
        </>
      )}
      {section && label && !exists && <button type="button" onClick={add}>{t('addStall')}</button>}
    </fieldset>
  );
}
