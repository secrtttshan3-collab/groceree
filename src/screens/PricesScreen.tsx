import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { LatestPrices } from '../components/LatestPrices';
import { PriceRow, useShownPrices } from '../components/PriceRow';
import { PricesLoaded } from '../components/PricesLoaded';
import { today } from '../core/dates';
import { itemLabel, resolve, searchable, searchItems, similar } from '../core/names';
import { compare } from '../core/prices';
import { unitType } from '../core/units';
import { useT } from '../i18n';
import { addBought, useCatalog, useNewId, useStore } from '../store/local';
import type { Remote } from '../store/remote';

export function PricesScreen({ remote, itemId }: { remote: Remote; itemId?: string }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<{ itemId: string; kindId: string | null } | null>(
    () => itemId && c.items.some(i => i.id === itemId) ? { itemId, kindId: null } : null);
  const name = query.trim();

  const choices = searchable(c);
  const found = name ? searchItems(query, choices) : [];
  const near = found.length ? [] : similar(query, choices.map(x => ({ id: x.id, texts: [...Object.values(x.names), ...x.aliases] })));
  const rows = found.length ? found : choices.filter(x => near.includes(x.id));

  return (
    <>
      <label>{t('findPrice')}
        <input type="search" autoComplete="off" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      {name && !rows.length && <p role="status">{t('nothingFound', { name })}</p>}
      {near.length > 0 && <p>{t('didYouMean')}</p>}
      {rows.length > 0 && (
        <ul className="plain rows">
          {rows.map(x => (
            <li key={x.id}>
              <button type="button" className="row" onClick={() => { setPicked({ itemId: x.itemId, kindId: x.kindId }); setQuery(''); }}>
                {itemLabel(c, lang, x.itemId, x.kindId)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!name && picked && (
        <>
          <button type="button" onClick={() => setPicked(null)}><Icon name="back" />{t('allPrices')}</button>
          <ItemPrices key={picked.kindId ?? picked.itemId} {...picked} remote={remote} />
        </>
      )}
      {!name && !picked && <LatestPrices onPick={id => setPicked({ itemId: id, kindId: null })} />}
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
    </section>
  );
}
