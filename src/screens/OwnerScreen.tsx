import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { RemotePhoto } from '../components/RemotePhoto';
import { itemLabel, placeLabel, similar } from '../core/names';
import { formatPesos } from '../core/units';
import { useT, type Key } from '../i18n';
import { amountText } from '../i18n/units';
import { useStore } from '../store/local';
import { PHOTO_CHANGED, type Named, type OwnerQueue, type Remote } from '../store/remote';
import { sync } from '../store/sync';
import type { Catalog, Item, Kind, Lang, Names, Place, Price } from '../types';
import { useAction } from '../useAction';
import { storeCode } from './StoreScreen';

const LANGS: [Lang, Key][] = [['en', 'langEn'], ['fil', 'langFil'], ['ceb', 'langCeb']];
type Entry = { type: 'item'; row: Item } | { type: 'kind'; row: Kind } | { type: 'place'; row: Place };

const allNames = (names: Names) => [...new Set(Object.values(names))].join(' / ');
const textOf = (e: Entry, items: Item[]): string => {
  if (e.type === 'place') return placeLabel([e.row], e.row.id);
  if (e.type === 'item') return allNames(e.row.names);
  const item = items.find(i => i.id === e.row.itemId);
  return `${item ? allNames(item.names) : '?'}: ${allNames(e.row.names)}`;
};
const entries = (c: Pick<Catalog, 'items' | 'kinds' | 'places'>): Entry[] => [
  ...c.items.map(row => ({ type: 'item' as const, row })),
  ...c.kinds.map(row => ({ type: 'kind' as const, row })),
  ...c.places.map(row => ({ type: 'place' as const, row })),
];
const PRICE_FIELD = { item: 'itemId', kind: 'kindId', place: 'placeId' } as const;

export function OwnerScreen({ remote }: { remote: Remote }) {
  const t = useT();
  const accountId = useStore(s => s.accountId);
  const catalog = useStore(s => s.catalog);
  const [queue, setQueue] = useState<OwnerQueue | 'refused' | null>(null);
  const [error, setError] = useState(false);
  // The queue leaves out a hidden price, so it stays here to be undone.
  const [justHidden, setJustHidden] = useState<OwnerQueue['prices']>([]);

  const load = useCallback(async () => {
    if (!accountId || !await remote.isOwner()) return setQueue('refused');
    await sync(remote);
    setQueue(await remote.ownerQueue());
  }, [remote, accountId]);
  const open = useCallback(() => {
    setError(false);
    load().catch(e => { console.error(e); setError(true); });
  }, [load]);
  useEffect(open, [open]);

  if (queue === 'refused') return <p>{t('ownerOnly')}</p>;
  if (!queue || !catalog) {
    return error
      ? <><p role="alert" className="banner">{t('tryAgain')}</p><button type="button" onClick={open}>{t('reload')}</button></>
      : <p role="status">{t('loading')}</p>;
  }

  const hidden = entries(catalog).filter(e => e.row.hidden && !e.row.mergedInto);
  const prices = [...queue.prices, ...justHidden.filter(p => !queue.prices.some(q => q.lineId === p.lineId))];
  const parts: [Key, Entry[]][] = [
    ['newItems', entries({ ...queue, kinds: [], places: [] })],
    ['newKinds', entries({ ...queue, items: [], places: [] })],
    ['newPlaces', entries({ ...queue, items: [], kinds: [] })],
    ['hiddenNames', hidden],
  ];
  return (
    <>
      <section>
        <h2>{t('reportedPrices')}</h2>
        {!prices.length && <p>{t('nothingToCheck')}</p>}
        {prices.map(p => (
          <PriceRow key={p.lineId} remote={remote} price={p} catalog={catalog} hidden={justHidden.some(h => h.lineId === p.lineId)}
            onSet={async hide => {
              setJustHidden(all => [...all.filter(h => h.lineId !== p.lineId), ...hide ? [p] : []]);
              await load();
            }} />
        ))}
      </section>
      <section>
        <h2>{t('stores')}</h2>
        {!queue.stores.length && <p>{t('nothingToCheck')}</p>}
        {queue.stores.map(s => <StoreRow key={s.id} remote={remote} store={s} name={placeLabel(catalog.places, s.placeId)} onDone={load} />)}
      </section>
      {parts.map(([title, rows]) => (
        <section key={title}>
          <h2>{t(title)}</h2>
          {!rows.length && <p>{t('nothingToCheck')}</p>}
          {rows.map(e => <NameRow key={e.row.id} remote={remote} entry={e} catalog={catalog} onDone={load} />)}
        </section>
      ))}
    </>
  );
}

function Row({ name, error, children }: { name: string; error: Key | null; children: ReactNode }) {
  const t = useT();
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="entry">
      <h3 id={id}>{name}</h3>
      {children}
      {error && <p role="alert" className="banner">{t(error)}</p>}
    </div>
  );
}

function PriceRow({ remote, price: p, catalog, hidden, onSet }: {
  remote: Remote; price: Price & { reports: number }; catalog: Catalog; hidden: boolean; onSet: (hide: boolean) => Promise<void>;
}) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const { busy, error, run } = useAction();
  const set = (hide: boolean) => run(async () => {
    await remote.ownerSetHidden('price', p.lineId, hide);
    await onSet(hide);
  });
  return (
    <Row name={`${itemLabel(catalog, lang, p.itemId, p.kindId)}, ${placeLabel(catalog.places, p.placeId)}`} error={error}>
      <p>{t('priceFor', { paid: formatPesos(p.paid), amount: amountText(t, p.amount, p.unit) })}, {p.date}. {t('reportedBy', { n: p.reports })}</p>
      {hidden && <p role="status"><strong>{t('priceHidden')}</strong></p>}
      <p className="actions">
        {!hidden && <button type="button" disabled={busy} onClick={() => set(true)}>{t('hide')}</button>}
        <button type="button" disabled={busy} onClick={() => set(false)}>{t(hidden ? 'restore' : 'priceIsRight')}</button>
      </p>
    </Row>
  );
}

function StoreRow({ remote, store, name, onDone }: { remote: Remote; store: OwnerQueue['stores'][number]; name: string; onDone: () => Promise<void> }) {
  const t = useT();
  const { busy, error, setError, run } = useAction();
  const [asked, setAsked] = useState(false);
  const [shownId, setShownId] = useState<string | null>(null); // the waiting photo on screen
  const { photo, waitingPhoto: waiting } = store;
  const isUnseen = waiting !== null && waiting.id !== shownId; // never approved like this
  const decide = (job: () => Promise<void>, failed?: Key) => run(async () => {
    try {
      await job();
    } catch (e) {
      if ((e as Error).message !== PHOTO_CHANGED) throw e;
      await onDone();
      return setError('photoChanged');
    }
    await onDone();
  }, failed);
  const picture = (id: string, onShown?: () => void) =>
    <RemotePhoto key={id} remote={remote} id={id} alt={t('photoOf', { place: name })} onShown={onShown} onReload={() => void run(onDone)} />;
  const removal = (id: string) =>
    <button type="button" disabled={busy} onClick={() => decide(() => remote.ownerSetPhoto(id, false))}>{t('removePhoto')}</button>;
  return (
    <Row name={name} error={error}>
      <p>{store.approved ? t('storeIsApproved') : t('storeCheck', { code: storeCode(store.id) })}</p>
      {photo && (
        <fieldset>
          <legend>{t('photoNow')}</legend>
          {picture(photo.id)}
          <p className="actions">{removal(photo.id)}</p>
        </fieldset>
      )}
      {waiting && (
        <fieldset>
          <legend>{t('photoNew')}</legend>
          {picture(waiting.id, () => setShownId(waiting.id))}
          <p className="actions">
            {/* Approving the store approves its photo too. */}
            {store.approved && <button type="button" disabled={busy || isUnseen} onClick={() => decide(() => remote.ownerSetPhoto(waiting.id, true))}>{t('approvePhoto')}</button>}
            {removal(waiting.id)}
          </p>
        </fieldset>
      )}
      {asked && <p role="alert">{t('removeStoreText')}</p>}
      <p className="actions">
        {asked ? <>
          <button type="button" disabled={busy} onClick={() => setAsked(false)}>{t('cancel')}</button>
          <button type="button" disabled={busy} onClick={() => decide(() => remote.ownerSetStore(store.id, false))}>{t('deleteYes')}</button>
        </> : <>
          {!store.approved && <button type="button" disabled={busy || isUnseen}
            onClick={() => decide(() => remote.ownerSetStore(store.id, true, waiting?.id), 'storeNotOpened')}>{t('approve')}</button>}
          <button type="button" disabled={busy} onClick={() => setAsked(true)}>{t('removeStore')}</button>
        </>}
      </p>
    </Row>
  );
}

function NameRow({ remote, entry, catalog, onDone }: { remote: Remote; entry: Entry; catalog: Catalog; onDone: () => Promise<void> }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState<'rename' | 'merge' | null>(null);
  const { type, row } = entry;
  const name = textOf(entry, catalog.items);
  const act = (job: () => Promise<void>) => run(async () => {
    await job();
    setOpen(null);
    await onDone();
  });
  const setHidden = (hide: boolean) => act(() => remote.ownerSetHidden(type, row.id, hide));

  return (
    <Row name={name} error={error}>
      {open === 'rename' && <Rename entry={entry} busy={busy} onCancel={() => setOpen(null)} onSave={n => act(() => remote.ownerRename(type, row.id, n))} />}
      {open === 'merge' && <Merge entry={entry} name={name} catalog={catalog} busy={busy} onCancel={() => setOpen(null)}
        onMerge={into => act(() => remote.ownerMerge(type, row.id, into))} />}
      {!open && <p className="actions">
        {row.hidden
          ? <button type="button" disabled={busy} onClick={() => setHidden(false)}>{t('restore')}</button>
          : <>
            <button type="button" disabled={busy} onClick={() => setHidden(false)}>{t('accept')}</button>
            <button type="button" disabled={busy} onClick={() => setOpen('rename')}>{t('rename')}</button>
            <button type="button" disabled={busy} onClick={() => setOpen('merge')}>{t('merge')}</button>
            <button type="button" disabled={busy} onClick={() => setHidden(true)}>{t('hide')}</button>
          </>}
      </p>}
    </Row>
  );
}

function Rename({ entry, busy, onCancel, onSave }: { entry: Entry; busy: boolean; onCancel: () => void; onSave: (names: Names) => void }) {
  const t = useT();
  const isPlace = entry.type === 'place';
  const [names, setNames] = useState<Names>(isPlace ? { en: entry.row.label } : entry.row.names); // a place has one name, sent as 'en'
  const [blank, setBlank] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const filled = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) as Names;
    if (Object.keys(filled).length) onSave(filled);
    else setBlank(true);
  };
  return (
    <form onSubmit={submit}>
      {(isPlace ? [['en', 'placeName']] as [Lang, Key][] : LANGS).map(([lang, key]) => (
        <label key={lang}>{t(key)}
          <input value={names[lang] ?? ''} maxLength={60} onChange={e => setNames({ ...names, [lang]: e.target.value })} />
        </label>
      ))}
      {blank && <p role="alert" className="banner">{t('nameNeeded')}</p>}
      <p className="actions">
        <button type="submit" disabled={busy}>{t('saveNames')}</button>
        <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>
      </p>
    </form>
  );
}

function Merge({ entry, name, catalog, busy, onCancel, onMerge }: {
  entry: Entry; name: string; catalog: Catalog; busy: boolean; onCancel: () => void; onMerge: (into: string) => void;
}) {
  const t = useT();
  const [into, setInto] = useState('');
  const others = entries(catalog)
    .filter(o => o.type === entry.type && o.row.id !== entry.row.id && !o.row.mergedInto && !o.row.hidden)
    .filter(o => o.type !== 'kind' || entry.type !== 'kind' || o.row.itemId === entry.row.itemId)
    .map(o => ({ id: o.row.id, text: textOf(o, catalog.items), texts: o.type === 'place' ? [o.row.label] : Object.values(o.row.names) }));
  const ownTexts = entry.type === 'place' ? [entry.row.label] : Object.values(entry.row.names);
  const near = new Set(ownTexts.flatMap(x => similar(x, others)));
  others.sort((a, b) => Number(near.has(b.id)) - Number(near.has(a.id)) || a.text.localeCompare(b.text));
  const target = others.find(o => o.id === into);
  const n = catalog.prices.filter(p => p[PRICE_FIELD[entry.type]] === entry.row.id).length;
  return (
    <>
      <label>{t('mergeInto')}
        <select value={into} onChange={e => setInto(e.target.value)}>
          <option value="">{t('choose')}</option>
          {others.map(o => <option key={o.id} value={o.id}>{o.text}</option>)}
        </select>
      </label>
      {target && <p role="status">{t('mergeText', { from: name, into: target.text, n })}</p>}
      <p className="actions">
        {target && <button type="button" disabled={busy} onClick={() => onMerge(target.id)}>{t('mergeYes')}</button>}
        <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>
      </p>
    </>
  );
}
