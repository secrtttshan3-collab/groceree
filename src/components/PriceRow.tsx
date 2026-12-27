import { useId, useMemo, useState } from 'react';
import { today } from '../core/dates';
import { itemLabel, placeLabel } from '../core/names';
import { isCurrent, unitPrice } from '../core/prices';
import { useT } from '../i18n';
import { ageText, sizeText } from '../i18n/units';
import { getState, update, useCatalog, useKnownPrices, useStore } from '../store/local';
import type { Remote } from '../store/remote';
import type { Price } from '../types';
import { useAction } from '../useAction';
import { usePerUnit } from './Bought';
import { Icon } from './Icon';
import { Money } from './Money';

/** Every price whose item, kind and place can be shown, under its merged names. */
export function useShownPrices(): Price[] {
  const known = useKnownPrices();
  const c = useCatalog();
  return useMemo(() => {
    const shown = (rows: { id: string; hidden: boolean }[]) => new Set(rows.filter(x => !x.hidden).map(x => x.id));
    const [items, kinds, places] = [shown(c.items), shown(c.kinds), shown(c.places)];
    return known.filter(p => items.has(p.itemId) && places.has(p.placeId) && (!p.kindId || kinds.has(p.kindId)));
  }, [known, c]);
}

export function PriceRow({ price: p, best, remote }: { price: Price; best?: boolean; remote: Remote }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const perUnit = usePerUnit();
  const id = useId();
  const day = today();
  const old = !isCurrent(p, c.items.find(i => i.id === p.itemId)!.type, day);
  return (
    <li className={best ? 'entry best' : 'entry'}>
      <div id={id} className={old ? 'old' : undefined}>
        <strong className="tag"><Money>{perUnit(unitPrice(p), p.unit)}</Money></strong>{old && <> (<strong>{t('oldPrice')}</strong>)</>}
        <div>{itemLabel(c, lang, p.itemId, p.kindId)}</div>
        <div>{placeLabel(c.places, p.placeId)}</div>
        <div>{sizeText(t, p)}, {ageText(t, p, day)}</div>
      </div>
      <LooksWrong lineId={p.lineId} about={id} remote={remote} />
    </li>
  );
}

function LooksWrong({ lineId, about, remote }: { lineId: string; about: string; remote: Remote }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [refused, setRefused] = useState(false);
  const marked = useStore(s => s.reportedIds?.includes(lineId) ?? false);
  const mine = useStore(s => s.lists.some(l => l.lines.some(x => x.id === lineId))); // fixed on the receipt instead
  const report = () => run(async () => {
    const user = await remote.userId();
    const signedIn = user !== null && user === getState().accountId;
    setRefused(!signedIn);
    if (!signedIn) return;
    await remote.reportPrice(lineId);
    update(s => ({ ...s, reportedIds: [...s.reportedIds ?? [], lineId] }));
  });
  if (mine) return null;
  if (marked) return <p role="status">{t('markedWrong')}</p>;
  return (
    <>
      <button type="button" className="flag" disabled={busy} aria-label={t('looksWrong')} title={t('looksWrong')} aria-describedby={about} onClick={report}><Icon name="flag" /></button>
      {refused && <p role="alert" className="banner">{t('signInToReport')} <a className="button" href="#account">{t('account')}</a></p>}
      {error && <p role="alert" className="banner">{t(error)}</p>}
    </>
  );
}
