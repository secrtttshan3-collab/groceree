import { useEffect, useRef, type CSSProperties } from 'react';
import { AddNames } from '../components/AddNames';
import { Icon } from '../components/Icon';
import { ItemPicker } from '../components/ItemPicker';
import { LatestPrices } from '../components/LatestPrices';
import { PriceRow, useShownPrices } from '../components/PriceRow';
import { PricesLoaded } from '../components/PricesLoaded';
import { today } from '../core/dates';
import { itemLabel, resolve } from '../core/names';
import { compare, usual as usualPrice } from '../core/prices';
import { formatPesos, unitType } from '../core/units';
import { useT } from '../i18n';
import { addBought, useCatalog, useNewId, useStore } from '../store/local';
import type { Remote } from '../store/remote';

/** What is picked is in the address, so the phone's Back button leads from one item to all prices. */
export function PricesScreen({ remote, itemId, kindId = null }: { remote: Remote; itemId?: string; kindId?: string | null }) {
  const t = useT();
  const c = useCatalog();
  const now = useNewId();
  const show = (itemId: string, kindId: string | null = null) => { location.hash = ['prices', itemId, kindId].filter(Boolean).join('/'); };
  return (
    <>
      <ItemPicker label="findPrice" onPick={show}>
        {itemId && c.items.some(i => i.id === now(itemId)) ? (
          <>
            <a className="button quiet" href="#prices"><Icon name="back" />{t('allPrices')}</a>
            <ItemPrices key={kindId ?? itemId} itemId={itemId} kindId={kindId} remote={remote} />
          </>
        ) : <LatestPrices onPick={id => show(id)} />}
      </ItemPicker>
      <PricesLoaded />
    </>
  );
}

function ItemPrices({ itemId: pickedItem, kindId: pickedKind, remote }: { itemId: string; kindId: string | null; remote: Remote }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const prices = useShownPrices();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  // Either may get a new id or be merged while the page is open.
  const now = useNewId();
  const itemId = resolve(now(pickedItem), c.items);
  const kindId = pickedKind && resolve(now(pickedKind), c.kinds);
  const item = c.items.find(i => i.id === itemId)!;
  const name = itemLabel(c, lang, itemId, kindId);
  const rows = compare(itemId, prices, item.type, today()).filter(r => !kindId || r.price.kindId === kindId);
  const usual = unitType(item.usualUnit);
  const types = [...new Set(rows.map(r => unitType(r.price.unit)))].sort((a, b) => Number(b === usual) - Number(a === usual));

  return (
    <section aria-labelledby="picked">
      <h2 id="picked" ref={heading} tabIndex={-1}>{name}</h2>
      {!rows.length && <p>{t('noPriceYet', { name })}</p>}
      {types.map(type => {
        const same = rows.filter(r => unitType(r.price.unit) === type);
        const now = same.filter(r => !r.old).map(r => r.perUnit); // cheapest first
        const [low, high] = [now[0], now.at(-1)!];
        const differs = now.length > 1 && high > low;
        const middle = differs ? usualPrice(same.map(r => r.price), { itemId, kindId, unit: same[0].price.unit }, item.type, today()) : null;
        return (
          <div key={type}>
            <h3>{t(`by_${type}`)}</h3>
            {differs && <Beam prices={now} middle={middle} />}
            <ul className="plain">
              {same.map(r => <PriceRow key={r.price.lineId} price={r.price} best={differs && !r.old && r.perUnit === low} remote={remote} />)}
            </ul>
          </div>
        );
      })}
      <button type="button" className={rows.length ? 'wide' : 'wide primary'} onClick={() => { location.hash = `shop/${addBought(itemId, kindId)}`; }}>
        <Icon name="plus" />{t('addPaid')}
      </button>
      <AddNames itemId={itemId} kindId={kindId} />
    </section>
  );
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500].map(pesos => pesos * 100);

/** The prices, cheapest first, as dots on a weighing beam that rests on the usual one. The list under it says the same in words. */
function Beam({ prices, middle }: { prices: number[]; middle: number | null }) {
  const t = useT();
  const pesos = (centavos: number) => formatPesos(Math.round(centavos));
  const [low, high] = [prices[0], prices.at(-1)!];
  const at = (x: number) => ({ '--at': (x - low) / (high - low) }) as CSSProperties;
  const step = STEPS.find(x => (high - low) / x <= 12) ?? high; // round amounts, and not too many
  const marks = Array.from({ length: Math.floor(high / step) - Math.ceil(low / step) + 1 }, (_, i) => (Math.ceil(low / step) + i) * step);
  return (
    <div className="beam">
      <span>{t('lowest')} <b>{pesos(low)}</b></span>
      <span>{t('highest')} <b>{pesos(high)}</b></span>
      <span aria-hidden="true">
        {marks.map(x => <s key={x} style={at(x)} />)}
        {[...new Set(prices)].map(x => <i key={x} style={at(x)} />)}
      </span>
      {middle !== null && <span style={at(middle)}>{t('usual')} <b>{pesos(middle)}</b></span>}
    </div>
  );
}
