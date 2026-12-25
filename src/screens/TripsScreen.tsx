import { useMemo, useState } from 'react';
import { daysBetween, today } from '../core/dates';
import { itemLabel, placeLabel } from '../core/names';
import { knownPrices } from '../core/prices';
import { openList } from '../core/receipts';
import { applyTrip, planTrips, type Trip, type TripStop } from '../core/trips';
import { formatPesos, unitType } from '../core/units';
import { useT, type Key } from '../i18n';
import { amountText } from '../i18n/units';
import { updateOpenList, useCatalog, useStore } from '../store/local';
import type { LatLng, Line, Price } from '../types';

const SIZES: Record<Trip['size'], Key> = { one: 'tripOne', two: 'tripTwo', cheapest: 'tripCheapest' };

export function TripsScreen() {
  const t = useT();
  const state = useStore(s => s);
  const { lang, catalogAt } = state;
  const c = useCatalog();
  const day = today();
  const [from, setFrom] = useState<LatLng | null>(null); // only ever kept here: see the privacy rules
  const [locating, setLocating] = useState<'busy' | 'failed' | null>(null);

  const lines = useMemo(() => openList(state).lines.filter(l => !l.ticked && l.paid === null), [state]);
  const plan = useMemo(() => planTrips(lines, knownPrices(state), c, day, from), [lines, state, c, day, from]);
  const lineOf = new Map(lines.map(l => [l.id, l]));
  const names = (ids: string[]) => ids.map(id => itemLabel(c, lang, lineOf.get(id)!.itemId, lineOf.get(id)!.kindId)).join('; ');

  const locate = () => {
    if (!navigator.geolocation) { setLocating('failed'); return; }
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setFrom({ lat: coords.latitude, lng: coords.longitude }); setLocating(null); },
      () => setLocating('failed'),
      { timeout: 20_000, maximumAge: 60_000 },
    );
  };
  const start = (trip: Trip) => {
    updateOpenList(l => applyTrip(l, trip));
    location.hash = 'list';
  };

  const back = <a className="button" href="#list">{t('backToList')}</a>;
  if (!lines.length) return <><p>{t('nothingToPlan')}</p>{back}</>;
  return (
    <>
      {back}
      {plan.trips.length > 0 && (
        <>
          <p><button type="button" disabled={locating === 'busy'} onClick={locate}>{t(locating === 'busy' ? 'locating' : 'useLocation')}</button></p>
          <p role="status">{t(from ? 'locationOn' : 'locationPrivate')}</p>
          {locating === 'failed' && <p role="alert" className="banner">{t('locationFailed')}</p>}
        </>
      )}
      {plan.trips.map(trip => (
        <TripCard key={trip.size} trip={trip} lines={lineOf} missing={names(trip.missing)} day={day} onStart={() => start(trip)} />
      ))}
      {plan.noPrice.length > 0 && <p className="banner">{t('noPrice', { names: names(plan.noPrice) })}</p>}
      {catalogAt && <p>{t('pricesLoaded', { when: new Date(catalogAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) })}</p>}
    </>
  );
}

interface CardProps { trip: Trip; lines: Map<string, Line>; missing: string; day: string; onStart: () => void }

function TripCard({ trip, lines, missing, day, onStart }: CardProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const stopName = (s: TripStop) => s.stopId === 'market' ? c.market.name : placeLabel(c.places, s.stopId);
  const distance = (metres: number) => {
    const rounded = Math.round(metres / 10) * 10;
    return rounded < 1000 ? t('aboutMetres', { n: rounded }) : t('aboutKm', { n: (metres / 1000).toFixed(1) });
  };
  const age = (p: Price) => {
    const days = daysBetween(p.date, day);
    return days < 1 ? t('boughtToday') : days === 1 ? t('boughtYesterday') : t('boughtDaysAgo', { n: days });
  };
  const size = (p: Price) => {
    const text = t('priceFor', { paid: formatPesos(p.paid), amount: amountText(t, p.amount, p.unit) });
    return ['bundle', 'pile'].includes(unitType(p.unit)) ? `${text}, ${t('sizesVary')}` : text;
  };

  return (
    <details>
      <summary>
        <h2>{t(SIZES[trip.size])}</h2>
        <span>{trip.stops.map(stopName).join(' + ')}</span>
        {trip.metres !== null && <span>{distance(trip.metres)}</span>}
        <strong>{t('totalIs', { amount: formatPesos(trip.total) })}</strong>
        {trip.saves !== null && <strong>{t('saves', { amount: formatPesos(trip.saves) })}</strong>}
        {missing && <span>{t('missing', { names: missing })}</span>}
      </summary>
      <ol className="plain">
        {trip.stops.map((s, i) => (
          <li key={s.stopId}>
            <h3>{i + 1}. {stopName(s)}</h3>
            <a className="button" target="_blank" rel="noreferrer"
              href={`https://www.google.com/maps/dir/?api=1&destination=${s.at.lat},${s.at.lng}`}>{t('directions', { place: stopName(s) })}</a>
            <ul>
              {s.lines.map(({ lineId, price, cost }) => {
                const l = lines.get(lineId)!;
                return (
                  <li key={lineId}>
                    {/* For "any kind", the kind this price is for. */}
                    <strong>{itemLabel(c, lang, l.itemId, l.kindId ?? price.kindId)}</strong>, {amountText(t, l.wanted, l.unit)}: <strong>{formatPesos(cost)}</strong>
                    {s.stopId === 'market' && <div>{placeLabel(c.places, price.placeId)}</div>}
                    <div>{size(price)}, {age(price)}</div>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      <button type="button" className="wide" onClick={onStart}>{t('startShopping')}</button>
    </details>
  );
}
