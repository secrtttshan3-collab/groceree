import { useMemo, useRef, useState } from 'react';
import { SHOP_RADIUS_M } from '../config';
import { metres } from '../core/geo';
import { placeLabel, plain, resolve, similar } from '../core/names';
import { useT, type Key } from '../i18n';
import { distanceText } from '../i18n/units';
import { update, useCatalog, useStore } from '../store/local';
import type { LatLng, Market, Place } from '../types';
import { useLocate } from '../useLocate';
import { MarketMap } from './MarketMap';

const RECENT = 5;
const digits = (s: string) => s.match(/\d+/g)?.join() ?? '';
const bare = (s: string) => plain(s).replaceAll(' ', ''); // the server ignores spaces too

function lookAlikes(label: string, places: Place[]): { alike: Place[]; exists: boolean } {
  const close = similar(bare(label), places.map(p => ({ id: p.id, texts: [bare(p.label)] })));
  // "Stall 8" and "Stall 9" are one letter apart but never the same stall.
  const alike = places.filter(p => close.includes(p.id) && (!digits(label) || !digits(p.label) || digits(p.label) === digits(label)));
  return { alike, exists: alike.some(p => bare(p.label) === bare(label)) };
}

export function PlacePicker({ value, none = 'placeNone', onPick }: { value: string | null; none?: Key; onPick: (placeId: string | null) => void }) {
  const t = useT();
  const c = useCatalog();
  const lists = useStore(s => s.lists);
  const [adding, setAdding] = useState<'stall' | 'shop' | null>(null);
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
    setAdding(null);
    box.current?.focus();
  };

  return (
    <>
      <div className="actions">
        <label className="field">{t('place')}
          {/* data-unclear: SaveBought must not save an id the server would refuse. */}
          <select ref={box} value={now ?? ''} data-unclear={isUnknown || undefined} onChange={e => onPick(e.target.value || null)}>
            {isUnknown && <option value={now}>{t('placeUnknown')}</option>}
            <option value="">{t(none)}</option>
            {options(t('recentPlaces'), recent)}
            {sections.map(s => options(s, rest.filter(p => p.type === 'stall' && (p.section ?? '') === s).sort(byLabel)))}
            {options(t('shops'), rest.filter(p => p.type === 'shop').sort(byLabel))}
          </select>
        </label>
        <button type="button" aria-expanded={adding === 'stall'} onClick={() => setAdding(adding === 'stall' ? null : 'stall')}>{t('newStall')}</button>
        <button type="button" aria-expanded={adding === 'shop'} onClick={() => setAdding(adding === 'shop' ? null : 'shop')}>{t('newShop')}</button>
      </div>
      {adding === 'stall' && <NewStall places={places} sections={c.market.sections} onPick={pick} />}
      {adding === 'shop' && <NewShop places={places} market={c.market} onPick={pick} />}
    </>
  );
}

function NewStall({ places, sections, onPick }: { places: Place[]; sections: string[]; onPick: (placeId: string) => void }) {
  const t = useT();
  const [section, setSection] = useState('');
  const [name, setName] = useState('');
  const label = name.trim().replace(/\s+/g, ' ');

  const { alike, exists } = lookAlikes(label, places.filter(p => p.type === 'stall' && p.section === section));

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
      <Alike places={alike} onPick={onPick} />
      {section && label && !exists && (
        <button type="button" onClick={() => onPick(addPlace({ type: 'stall', label, section, lat: null, lng: null }))}>{t('addStall')}</button>
      )}
    </fieldset>
  );
}

function NewShop({ places, market, onPick }: { places: Place[]; market: Market; onPick: (placeId: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [pin, setPin] = useState<LatLng | null>(null); // may be where the shopper is, so it stays here until confirmed
  const { locating, locate } = useLocate(setPin, { enableHighAccuracy: true });
  const label = name.trim().replace(/\s+/g, ' ');
  const { alike, exists } = lookAlikes(label, places.filter(p => p.type === 'shop'));
  const away = pin && metres(market, pin);
  const isNear = away !== null && away <= SHOP_RADIUS_M;

  return (
    <fieldset>
      <legend>{t('newShop')}</legend>
      <label>{t('shopName')}
        <input type="text" autoComplete="off" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <Alike places={alike} onPick={onPick} />
      <p>{t('pinHelp')}</p>
      <button type="button" disabled={locating === 'busy'} onClick={locate}>{t(locating === 'busy' ? 'locating' : 'hereNow')}</button>
      <p>{t('pinPrivate')}</p>
      {locating === 'failed' && <p role="alert" className="banner">{t('locationFailed')}</p>}
      <MarketMap market={market} pins={pin ? [{ id: 'new', at: pin }] : []} within={SHOP_RADIUS_M} onTap={setPin} />
      <p role="status">{isNear && t('pinAway', { distance: distanceText(t, away) })}</p>
      {away !== null && !isNear && (
        <p role="alert" className="banner">{t('pinTooFar', { distance: distanceText(t, away), km: SHOP_RADIUS_M / 1000 })}</p>
      )}
      {label && !exists && pin && isNear && (
        <button type="button" onClick={() => onPick(addPlace({ type: 'shop', label, section: null, lat: pin.lat, lng: pin.lng }))}>{t('addShop')}</button>
      )}
    </fieldset>
  );
}

function Alike({ places, onPick }: { places: Place[]; onPick: (placeId: string) => void }) {
  const t = useT();
  if (!places.length) return null;
  return (
    <>
      <p>{t('didYouMean')}</p>
      <ul className="plain">
        {places.map(p => <li key={p.id}><button type="button" className="wide" onClick={() => onPick(p.id)}>{placeLabel(places, p.id)}</button></li>)}
      </ul>
    </>
  );
}

function addPlace(p: Omit<Place, 'id' | 'mergedInto' | 'hidden'>): string {
  const place: Place = { ...p, id: crypto.randomUUID(), mergedInto: null, hidden: false };
  update(s => ({ ...s, newPlaces: [...s.newPlaces, place] }));
  return place.id;
}
