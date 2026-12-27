import { useEffect, useRef } from 'react';
import { AddNames } from '../components/AddNames';
import { Icon } from '../components/Icon';
import { ItemPicker } from '../components/ItemPicker';
import { LatestPrices } from '../components/LatestPrices';
import { PriceRow, useShownPrices } from '../components/PriceRow';
import { PricesLoaded } from '../components/PricesLoaded';
import { today } from '../core/dates';
import { itemLabel, resolve } from '../core/names';
import { compare } from '../core/prices';
import { unitType } from '../core/units';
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
            <a className="button" href="#prices"><Icon name="back" />{t('allPrices')}</a>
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
      {types.map(type => (
        <div key={type}>
          <h3>{t(`by_${type}`)}</h3>
          <ul className="plain">
            {rows.filter(r => unitType(r.price.unit) === type).map(r => <PriceRow key={r.price.lineId} price={r.price} remote={remote} />)}
          </ul>
        </div>
      ))}
      <button type="button" className={rows.length ? 'wide' : 'wide primary'} onClick={() => { location.hash = `shop/${addBought(itemId, kindId)}`; }}>
        <Icon name="plus" />{t('addPaid')}
      </button>
      <AddNames itemId={itemId} kindId={kindId} />
    </section>
  );
}
