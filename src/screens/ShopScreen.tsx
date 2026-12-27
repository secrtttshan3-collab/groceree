import { useEffect, useMemo } from 'react';
import { BoughtFields, SaveBought, usePerUnit } from '../components/Bought';
import { Icon } from '../components/Icon';
import { AddLine } from '../components/ItemPicker';
import { StallPhoto } from '../components/StallPhoto';
import { stampAfter, today } from '../core/dates';
import { itemLabel, placeLabel, stopLabel } from '../core/names';
import { placeKey } from '../core/photos';
import { unitPrice } from '../core/prices';
import { finish, openList, total } from '../core/receipts';
import { expectedCosts } from '../core/trips';
import { formatPesos, sizeVaries, toBase } from '../core/units';
import { useT } from '../i18n';
import { amountText } from '../i18n/units';
import { update, updateOpenList, useCatalog, useKnownPrices, useOpenLine, useStore } from '../store/local';
import type { Line } from '../types';

/** `lineId`: the line to unfold, when the page was opened for one. */
export function ShopScreen({ lineId }: { lineId?: string }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const state = useStore(s => s);
  const { lines } = openList(state);
  const ticked = lines.filter(l => l.ticked);
  const toBuy = lines.filter(l => !l.ticked);
  const day = today();
  const date = useStore(s => s.shopDate) ?? day;
  const at = (l: Line) => l.placeId && placeKey(state, l.placeId);
  const stops = lines.map(l => l.placeId && stopLabel(c, l.placeId));
  const { openId, setOpenId, fold } = useOpenLine(lines, lineId ?? ticked.filter(l => l.paid === null).at(-1)?.id ?? null);
  // Unfolding one line folds another, which moves this one.
  useEffect(() => { if (openId) document.getElementById(`line-${openId}`)?.scrollIntoView?.({ block: 'nearest' }); }, [openId]);

  // Several things from one stall: one photo, at the first thing bought there, which also asks for one.
  const hasPhoto = (l: Line) => (ticked.find(x => at(x) === at(l)) ?? lines.find(x => at(x) === at(l))) === l;

  const perUnit = usePerUnit();
  const prices = useKnownPrices();
  const planned = JSON.stringify(lines.map(l => [l.id, l.itemId, l.kindId, l.placeId, l.wanted, l.unit])); // what is paid changes nothing, and typing it must stay quick
  const expected = useMemo(() => expectedCosts(lines, prices, c, day), [planned, prices, c, day]);
  const known = toBuy.flatMap(l => expected.get(l.id)?.cost ?? []);
  const unknown = toBuy.length - known.length;
  /** What to haggle with: "Price to expect: ₱380 per kilo (Total ₱760)" */
  const hint = (l: Line) => {
    const x = expected.get(l.id);
    if (!x) return null;
    const notes = [
      !l.kindId && x.price.kindId && itemLabel(c, lang, x.price.itemId, x.price.kindId),
      toBase(l.wanted, l.unit).amount !== 1 && t('totalIs', { amount: formatPesos(x.cost) }),
      sizeVaries(l.unit) && t('sizesVary'),
    ].filter(Boolean).join(', ');
    return t('expected', { price: perUnit(unitPrice(x.price), x.price.unit) }) + (notes && ` (${notes})`);
  };
  const paid = (l: Line) => [l.bought && amountText(t, l.bought, l.unit), l.paid === null ? t('blankPrice') : formatPesos(l.paid)].filter(Boolean).join(', ');

  const change = (id: string, part: Partial<Line>) =>
    updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === id ? { ...x, ...part } : x) }));
  const save = () => {
    let saved = '';
    update(s => {
      const open = openList(s);
      if (!open.lines.some(l => l.ticked)) return s; // already finished, in another tab
      const { receipt, next } = finish(open, s.accountId !== null, new Date());
      saved = receipt.id;
      // Something unticked again was not bought after all.
      const left = { ...next, updatedAt: stampAfter(open.updatedAt), lines: next.lines.map(l => ({ ...l, bought: null, paid: null })) };
      return { ...s, shopDate: undefined, lists: [...s.lists.map(l => l.id === left.id ? left : l), { ...receipt, date }] };
    });
    location.hash = `receipts/${saved}`;
  };

  return (
    <>
      <a className="button quiet" href="#list"><Icon name="back" />{t('backToList')}</a>
      {lines.length > 0 && (
        <>
          <p>{t('shopHelp')}</p>
          {/* Stays in sight, to know before the next stall whether the money will do. */}
          <p className="progress">
            <strong>{t('boughtCount', { n: ticked.length, all: lines.length })}</strong>
            <strong>{t('paidSoFar', { amount: formatPesos(total({ lines: ticked })) })}</strong>
            {known.length > 0 && <small>
              {t('stillToBuy', { amount: formatPesos(Math.round(known.reduce((sum, x) => sum + x, 0) / 100) * 100) })}{unknown > 0 && ` (${t('withoutPrice', { n: unknown })})`}
            </small>}
            <span aria-hidden="true"><i style={{ transform: `scaleX(${ticked.length / lines.length})` }} /></span>
          </p>
        </>
      )}
      <SaveBought lines={ticked} label={t('finish')} onSave={save}
        date={date} onDate={text => update(s => ({ ...s, shopDate: text || undefined }))}>
        <ul className="plain">
          {/* One flat list, so a line keeps its place and what is being typed when its stall changes. */}
          {lines.map((l, i) => {
            const place = l.placeId && placeLabel(c.places, l.placeId);
            const photo = l.placeId && hasPhoto(l) && <StallPhoto placeId={l.placeId} offer={l.ticked} />;
            const isOpen = openId === l.id;
            return (
              <li key={l.id} id={`line-${l.id}`}>
                {(i === 0 || stops[i] !== stops[i - 1]) && <h2>{stops[i] ?? t('noPlaceYet')}</h2>}
                {place && place !== stops[i] && (i === 0 || at(l) !== at(lines[i - 1])) && <h3>{place}</h3>}
                <fieldset aria-label={itemLabel(c, lang, l.itemId, l.kindId)}>
                  <label className="check">
                    <input type="checkbox" checked={l.ticked} onChange={e => {
                      change(l.id, { ticked: e.target.checked, bought: l.bought ?? l.wanted });
                      if (e.target.checked) setOpenId(l.id);
                    }} />
                    <span>{itemLabel(c, lang, l.itemId, l.kindId)}{!l.ticked && `, ${amountText(t, l.wanted, l.unit)}`}</span>
                  </label>
                  {l.ticked ? (
                    <details className="more" {...fold(l.id)}>
                      <summary><span>{isOpen ? hint(l) : paid(l)}</span><strong>{t(isOpen ? 'close' : 'changePrice')}</strong></summary>
                      <BoughtFields line={l} onChange={part => change(l.id, part)} />
                      {photo}
                    </details>
                  ) : <>{hint(l) && <p className="hint">{hint(l)}</p>}{photo}</>}
                </fieldset>
              </li>
            );
          })}
        </ul>
        <AddLine label={lines.length ? 'addMore' : 'whatBought'} part={{ ticked: true }} />
      </SaveBought>
    </>
  );
}
