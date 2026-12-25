import { useEffect, useMemo, useRef, useState } from 'react';
import { MarketMap } from '../components/MarketMap';
import { PriceRow, useShownPrices } from '../components/PriceRow';
import { PricesLoaded } from '../components/PricesLoaded';
import { useT } from '../i18n';
import { useCatalog } from '../store/local';
import type { Remote } from '../store/remote';

const MARKET = 'market';

export function MapScreen({ remote }: { remote: Remote }) {
  const t = useT();
  const c = useCatalog();
  const [chosen, setChosen] = useState<string | null>(null);
  const stops = useMemo(() => [
    { id: MARKET, name: c.market.name, at: { lat: c.market.lat, lng: c.market.lng } },
    ...c.places.flatMap(({ id, type, label, lat, lng, hidden, mergedInto }) =>
      type === 'shop' && lat !== null && lng !== null && !hidden && !mergedInto ? [{ id, name: label, at: { lat, lng } }] : [])
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
  ].map((s, i) => ({ ...s, n: i + 1 })), [c]);
  const stop = stops.find(s => s.id === chosen);

  return (
    <>
      <p>{t('mapHelp')}</p>
      <MarketMap market={c.market} pins={stops} chosen={chosen} onPin={setChosen} />
      {stop && <StopPrices key={stop.id} id={stop.id} name={stop.name} remote={remote} />}
      <h2>{t('places')}</h2>
      <ul className="plain">
        {stops.map(s => (
          <li key={s.id}>
            <button type="button" className="wide" aria-pressed={s.id === chosen} onClick={() => setChosen(s.id)}>{s.n}. {s.name}</button>
          </li>
        ))}
      </ul>
      <PricesLoaded />
    </>
  );
}

function StopPrices({ id, name, remote }: { id: string; name: string; remote: Remote }) {
  const t = useT();
  const c = useCatalog();
  const prices = useShownPrices();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const stalls = new Set(c.places.filter(p => p.type === 'stall').map(p => p.id));
  const rows = prices.filter(p => id === MARKET ? stalls.has(p.placeId) : p.placeId === id).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section aria-labelledby="stop">
      <h2 id="stop" ref={heading} tabIndex={-1}>{name}</h2>
      {!rows.length && <p>{t('noPricesHere')}</p>}
      <ul className="plain">{rows.map(p => <PriceRow key={p.lineId} price={p} remote={remote} />)}</ul>
    </section>
  );
}
