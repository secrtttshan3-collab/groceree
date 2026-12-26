import { useCallback, useEffect, useRef, useState } from 'react';
import { usePerUnit } from '../components/Bought';
import { ItemPicker } from '../components/ItemPicker';
import { KindField, NumberField, readAmount, UnitField } from '../components/LineFields';
import { Money } from '../components/Money';
import { PhotoInputs } from '../components/PhotoInputs';
import { PlacePicker } from '../components/PlacePicker';
import { RemotePhoto } from '../components/RemotePhoto';
import { today } from '../core/dates';
import { itemLabel, placeLabel, resolve, withOwn } from '../core/names';
import { isCurrent, isOdd, knownPrices, unitPrice, usual } from '../core/prices';
import { parseMoney, pesosText } from '../core/units';
import { useT, type Key } from '../i18n';
import { ageText, sizeText } from '../i18n/units';
import { getState, useCatalog, useNewId, useStore } from '../store/local';
import { Offline, type Remote, type Store, type StorePrice } from '../store/remote';
import { sync } from '../store/sync';
import type { Price } from '../types';
import { useAction } from '../useAction';

/** Shown to the store and to the owner, who compares the two at the stall. Nobody else ever gets the id. */
export const storeCode = (storeId: string): string => storeId.slice(0, 4).toUpperCase();

type Draft = Omit<StorePrice, 'amount' | 'paid'> & { amount: number | null; paid: number | null }; // null while blank or unclear

/** The id the server knows it by, once sent. Read from the state, because a sync may have changed it since the screen was drawn. */
const serverId = (id: string): string => getState().movedIds?.[id] ?? id;

/** Unlike receipts, a store's prices are not kept on the phone, so posting needs a signal. */
export function StoreScreen({ remote }: { remote: Remote }) {
  const t = useT();
  const accountId = useStore(s => s.accountId);
  const c = useCatalog();
  const now = useNewId();
  const { busy, error, run } = useAction();
  const [store, setStore] = useState<Store | 'signedOut' | null>(); // undefined until loaded, null when there is none
  const [place, setPlace] = useState<string | null>(null);

  const load = useCallback(async () => {
    const user = await remote.userId();
    setStore(user && user === accountId ? await remote.myStore() : 'signedOut');
  }, [remote, accountId]);
  useEffect(() => { void run(load); }, [load]);

  const act = (job: () => Promise<void>, failed?: Key) => run(async () => {
    const { newItems, newKinds, newPlaces } = getState();
    // The server must know a name or place typed here before a store can use it.
    if (newItems.length + newKinds.length + newPlaces.length && await sync(remote) === 'offline') throw new Offline();
    await job();
    await load();
    await sync(remote); // so Prices and trips on this phone show it too
  }, failed);

  const problem = error && <p role="alert" className="banner">{t(error)}</p>;
  if (store === undefined) {
    return error ? <>{problem}<button type="button" onClick={() => run(load)}>{t('reload')}</button></> : <p role="status">{t('loading')}</p>;
  }
  if (store === 'signedOut') return <p>{t('storeSignIn')} <a className="button" href="#account">{t('account')}</a></p>;
  if (!store) {
    return (
      <>
        <p>{t('storeIntro')}</p>
        <PlacePicker value={place && now(place)} none="choose" onPick={setPlace} />
        {problem}
        <p>
          <button type="button" className="wide primary" disabled={busy || !place}
            onClick={() => act(() => remote.openStore(serverId(place!)), 'storeNotOpened')}>{t('storeAsk')}</button>
        </p>
      </>
    );
  }
  return (
    <>
      <h2>{placeLabel(c.places, store.placeId)}</h2>
      <p className={store.approved ? undefined : 'banner'}>{store.approved ? t('storeApproved') : t('storeWaiting', { code: storeCode(store.id) })}</p>
      {problem}
      <StorePhotos store={store} remote={remote} busy={busy} act={act} onReload={() => void run(load)} />
      <StorePrices store={store} remote={remote} busy={busy} act={act} />
      <CloseStore busy={busy} onClose={() => act(() => remote.deleteList(store.id))} />
    </>
  );
}

interface PartProps { store: Store; remote: Remote; busy: boolean; act: (job: () => Promise<void>) => Promise<void> }

function StorePhotos({ store, remote, busy, act, onReload }: PartProps & { onReload: () => void }) {
  const t = useT();
  const c = useCatalog();
  const photos = [
    { photo: store.photo, text: t('storePhotoPublic') },
    { photo: store.waitingPhoto, text: t(store.approved ? 'storePhotoWaiting' : 'storePhotoLater') },
  ];
  return (
    <section>
      <h2>{t('storePhotoTitle')}</h2>
      <p>{t('storePhotoHelp')}</p>
      {photos.map(({ photo, text }) => photo && (
        <div key={photo.id}>
          <RemotePhoto remote={remote} id={photo.id} alt={t('photoOf', { place: placeLabel(c.places, store.placeId) })} onReload={onReload} />
          <p>{text}</p>
        </div>
      ))}
      <div className="actions">
        <PhotoInputs take="takeStorePhoto" onPick={jpeg => act(() => remote.saveStorePhoto(jpeg))} />
        {(store.photo || store.waitingPhoto) &&
          <button type="button" className="quiet" disabled={busy} onClick={() => act(() => remote.removeStorePhoto())}>{t('removePhoto')}</button>}
      </div>
    </section>
  );
}

function StorePrices({ store, remote, busy, act }: PartProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const priceText = usePerUnit();
  const now = useNewId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const day = today();
  const label = (p: { itemId: string; kindId: string | null }) => itemLabel(c, lang, now(p.itemId), p.kindId && now(p.kindId));
  const prices = [...store.prices].sort((a, b) => label(a).localeCompare(label(b)));
  // The phone may not have loaded the item yet, when it was added on another one.
  const isOld = (p: Price) => c.items.some(i => i.id === resolve(p.itemId, c.items) && !isCurrent(p, i.type, day));

  const start = (d: Draft) => { setDraft(d); setSaved(null); };
  const pick = (itemId: string, kindId: string | null) => {
    // Not from the catalogue on screen: the item may have been added a moment ago.
    const item = withOwn(getState().catalog!, getState()).items.find(i => i.id === itemId);
    start({ lineId: null, itemId, kindId, amount: 1, unit: item?.usualUnit ?? 'kg', paid: null });
  };
  const save = ({ lineId, itemId, kindId, amount, unit, paid }: Draft) => act(async () => {
    await remote.saveStorePrice({ lineId, itemId: serverId(itemId), kindId: kindId && serverId(kindId), amount: amount!, unit, paid: paid! });
    setDraft(null);
    setSaved({ lineId, itemId, kindId, amount, unit, paid });
  });

  return (
    <>
      {draft
        ? <PriceForm key={`${draft.lineId} ${draft.itemId}`} draft={draft} title={label(draft)} placeId={store.placeId} busy={busy}
            onChange={part => setDraft({ ...draft, ...part })} onSave={() => save(draft)} onCancel={() => setDraft(null)} />
        : <ItemPicker label="whatSell" onPick={pick} />}
      <p role="status">{saved && t('storePriceSaved', { name: label(saved) })}</p>
      <h2>{t('myPrices')}</h2>
      {!prices.length && <p>{t('noStorePrices')}</p>}
      {prices.some(p => p.date !== day) && (
        <button type="button" className="wide" disabled={busy} onClick={() => act(() => remote.confirmStorePrices())}>{t('confirmPrices')}</button>
      )}
      <ul className="plain">
        {prices.map(p => (
          <li key={p.lineId} className="entry">
            <div id={`price-${p.lineId}`} className={isOld(p) ? 'old' : undefined}>
              <strong className="tag"><Money>{priceText(unitPrice(p), p.unit)}</Money></strong>{isOld(p) && <> (<strong>{t('oldPrice')}</strong>)</>}
              <div><strong>{label(p)}</strong></div>
              <div>{sizeText(t, p)}, {ageText(t, p, day)}</div>
            </div>
            <div className="actions">
              <button type="button" disabled={busy} aria-describedby={`price-${p.lineId}`} onClick={() => start(p)}>{t('changePrice')}</button>
              <button type="button" disabled={busy} aria-describedby={`price-${p.lineId}`} onClick={() => act(() => remote.removeStorePrice(p.lineId))}>{t('remove')}</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

interface FormProps {
  draft: Draft; title: string; placeId: string; busy: boolean;
  onChange: (part: Partial<Draft>) => void; onSave: () => void; onCancel: () => void;
}

function PriceForm({ draft, title, placeId, busy, onChange, onSave, onCancel }: FormProps) {
  const t = useT();
  const priceText = usePerUnit();
  const box = useRef<HTMLFieldSetElement>(null);
  const [normal, setNormal] = useState<number | null>(null); // the usual price, while asking whether this one is right
  useEffect(() => { box.current?.querySelector('input')?.focus(); }, []);

  const { amount, unit, paid } = draft;
  const price = amount && paid ? unitPrice({ amount, unit, paid }) : null;
  const change = (part: Partial<Draft>) => { setNormal(null); onChange(part); };
  const save = () => {
    const s = getState();
    const c = withOwn(s.catalog!, s);
    const target = { itemId: resolve(serverId(draft.itemId), c.items), kindId: draft.kindId && resolve(serverId(draft.kindId), c.kinds), unit };
    const item = c.items.find(i => i.id === target.itemId);
    const others = knownPrices(s).filter(p => !(p.byStore && p.placeId === placeId)); // not the price this one replaces
    const middle = item ? usual(others, target, item.type, today()) : null;
    if (isOdd(price!, middle)) setNormal(middle);
    else onSave();
  };

  return (
    <fieldset ref={box}>
      <legend>{title}</legend>
      <div className="pay">
        <NumberField label={t('storePrice')} bad={t('badMoney')} name="paid-store" text={pesosText(paid)} read={parseMoney} onChange={x => change({ paid: x })} />
        <NumberField label={t('priceIsFor')} bad={t('badAmount')} text={amount === null ? '' : String(amount)} read={readAmount} onChange={x => change({ amount: x })} />
        <UnitField line={draft} onChange={change} />
      </div>
      {price !== null && <p><strong className="tag"><Money>{priceText(price, unit)}</Money></strong></p>}
      <KindField line={draft} onChange={change} />
      {normal !== null && price !== null && (
        <div role="alert" className="banner">
          <p>{t('isThatRight')}</p>
          <p>{t('oddPrice', { name: title, price: priceText(price, unit), usual: priceText(normal, unit) })}</p>
        </div>
      )}
      <p className="actions">
        {normal === null
          ? <button type="button" className="primary" disabled={busy || price === null} onClick={save}>{t('saveNames')}</button>
          : <button type="button" className="primary" disabled={busy} onClick={onSave}>{t('oddKeep')}</button>}
        <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>
      </p>
    </fieldset>
  );
}

function CloseStore({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  const t = useT();
  const [asked, setAsked] = useState(false);
  return (
    <section>
      <h2>{t('closeStore')}</h2>
      {asked && <p role="alert">{t('closeStoreText')}</p>}
      <p className="actions">
        {asked ? <>
          <button type="button" disabled={busy} onClick={() => setAsked(false)}>{t('cancel')}</button>
          <button type="button" disabled={busy} onClick={onClose}>{t('deleteYes')}</button>
        </> : <button type="button" disabled={busy} onClick={() => setAsked(true)}>{t('closeStore')}</button>}
      </p>
    </section>
  );
}
