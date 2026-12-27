import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Money } from '../components/Money';
import { PricesLoaded } from '../components/PricesLoaded';
import { StallPhoto } from '../components/StallPhoto';
import { today } from '../core/dates';
import { itemLabel, placeLabel } from '../core/names';
import { openList } from '../core/receipts';
import { applyTrip, planTrips, type Trip, type TripStop } from '../core/trips';
import { formatPesos } from '../core/units';
import { useT, type Key } from '../i18n';
import { ageText, amountText, distanceText, sizeText } from '../i18n/units';
import { updateOpenList, useCatalog, useKnownPrices, useStore } from '../store/local';
import { useStorePhotos } from '../store/photos';
import type { Remote } from '../store/remote';
import type { LatLng, Line } from '../types';
import { useLocate } from '../useLocate';

const SIZES: Record<Trip['size'], Key> = { one: 'tripOne', two: 'tripTwo', cheapest: 'tripCheapest' };

export function TripsScreen({ remote }: { remote: Remote }) {
  const t = useT();
  const state = useStore(s => s);
  const { lang } = state;
  const c = useCatalog();
  const day = today();
  const [from, setFrom] = useState<LatLng | null>(null); // only ever kept here: see the privacy rules
  const { locating, locate } = useLocate(setFrom, { maximumAge: 60_000 });

  const lines = useMemo(() => openList(state).lines.filter(l => !l.ticked && l.paid === null), [state]);
  const prices = useKnownPrices();
  const plan = useMemo(() => planTrips(lines, prices, c, day, from), [lines, prices, c, day, from]);
  useStorePhotos(remote, plan.trips.flatMap(x => x.stops).flatMap(s => s.lines).map(l => l.price.placeId).join());
  const lineOf = new Map(lines.map(l => [l.id, l]));
  const names = (ids: string[]) => ids.map(id => itemLabel(c, lang, lineOf.get(id)!.itemId, lineOf.get(id)!.kindId)).join('; ');

  const start = (trip: Trip) => {
    updateOpenList(l => applyTrip(l, trip));
    location.hash = 'shop';
  };

  const back = <a className="button quiet" href="#list"><Icon name="back" />{t('backToList')}</a>;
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
      {!plan.trips.length && <><p>{t('firstPrices')}</p><p><a className="button wide primary" href="#shop">{t('startShopping')}</a></p></>}
      <PricesLoaded />
    </>
  );
}

interface CardProps { trip: Trip; lines: Map<string, Line>; missing: string; day: string; onStart: () => void }

function TripCard({ trip, lines, missing, day, onStart }: CardProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const kinds = trip.stops.flatMap(s => s.lines).filter(x => x.price.kindId && !lines.get(x.lineId)!.kindId)
    .map(({ price }) => itemLabel(c, lang, price.itemId, price.kindId)).join('; ');
  const stopName = (s: TripStop) => s.stopId === 'market' ? c.market.name : placeLabel(c.places, s.stopId);

  return (
    <details>
      <summary className="sum trip">
        <h2>{t(SIZES[trip.size])}</h2>
        {/* One bag for each stop, which the names below say in words. */}
        <span className="bags" aria-hidden="true">{trip.stops.map(s => <Icon key={s.stopId} name="bag" />)}</span>
        <strong className="tag"><Money>{t('totalIs', { amount: formatPesos(trip.total) })}</Money></strong>
        {trip.saves !== null && <strong className="save">{t('saves', { amount: formatPesos(trip.saves) })}</strong>}
        <span className="full">{trip.stops.map(stopName).join(' + ')}{trip.metres !== null && <span className="small">{distanceText(t, trip.metres)}</span>}</span>
        {kinds && <span className="full">{t('kindUsed', { names: kinds })}</span>}
        {missing && <span className="full">{t('missing', { names: missing })}</span>}
      </summary>
      <ol className="plain">
        {trip.stops.map((s, i) => (
          <li key={s.stopId}>
            <h3>{i + 1}. {stopName(s)}</h3>
            {s.stopId !== 'market' && <StallPhoto placeId={s.stopId} />}
            <a className="button" target="_blank" rel="noreferrer"
              href={`https://www.google.com/maps/dir/?api=1&destination=${s.at.lat},${s.at.lng}`}>{t('directions', { place: stopName(s) })}</a>
            <ul className="plain">
              {s.lines.map(({ lineId, price, cost }) => {
                const l = lines.get(lineId)!;
                return (
                  <li key={lineId} className="entry">
                    {/* For "any kind", the kind this price is for. */}
                    <strong>{itemLabel(c, lang, l.itemId, l.kindId ?? price.kindId)}</strong>, {amountText(t, l.wanted, l.unit)}: <strong>{formatPesos(cost)}</strong>
                    {s.stopId === 'market' && <><div>{placeLabel(c.places, price.placeId)}</div><StallPhoto placeId={price.placeId} /></>}
                    <div>{sizeText(t, price)}, {ageText(t, price, day)}</div>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      <button type="button" className="wide primary" onClick={onStart}>{t('startShopping')}</button>
    </details>
  );
}
