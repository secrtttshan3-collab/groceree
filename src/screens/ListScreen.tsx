import { Fragment, useMemo, useState } from 'react';
import { AddNames } from '../components/AddNames';
import { usePerUnit } from '../components/Bought';
import { Icon } from '../components/Icon';
import { AddLine, focusOnce } from '../components/ItemPicker';
import { LatestPrices } from '../components/LatestPrices';
import { KindField, NumberField, readAmount, UnitField } from '../components/LineFields';
import { StallPhoto } from '../components/StallPhoto';
import { today } from '../core/dates';
import { itemLabel, placeLabel } from '../core/names';
import { unitPrice } from '../core/prices';
import { openList } from '../core/receipts';
import { lowestCosts } from '../core/trips';
import { useT } from '../i18n';
import { amountText } from '../i18n/units';
import { updateOpenList, useCatalog, useKnownPrices, useOpenLine, useStore } from '../store/local';
import type { Line, Price } from '../types';

export function ListScreen() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const { lines } = openList(useStore(s => s));
  const { fold } = useOpenLine(lines);
  const prices = useKnownPrices();
  const day = today();
  const lowest = useMemo(() => lowestCosts(lines, prices, c, day), [lines, prices, c, day]);
  const [removed, setRemoved] = useState<{ line: Line; at: number } | null>(null); // the last one, until this page is left
  const remove = (line: Line) => {
    setRemoved({ line, at: lines.indexOf(line) });
    updateOpenList(l => ({ ...l, lines: l.lines.filter(x => x.id !== line.id) }));
  };
  const undo = ({ line, at }: { line: Line; at: number }) => {
    updateOpenList(l => ({ ...l, lines: l.lines.toSpliced(at, 0, line) }));
    setRemoved(null);
  };
  const putBack = removed && (
    <li key={removed.line.id} className="removed">
      <span role="status">{t('removed', { name: itemLabel(c, lang, removed.line.itemId, removed.line.kindId) })}</span>
      <button type="button" ref={focusOnce} onClick={() => undo(removed)}>{t('undo')}</button>
    </li>
  );
  return (
    <>
      <div className="hero"><AddLine label="needItem" /></div>
      {(lines.length > 0 || putBack) && (
        <ul className="plain lines">
          {lines.map((l, i) => <Fragment key={l.id}>{removed?.at === i && putBack}<ListLine line={l} lowest={lowest.get(l.id)?.price} fold={fold(l.id)} onRemove={() => remove(l)} /></Fragment>)}
          {removed && removed.at >= lines.length && putBack}
        </ul>
      )}
      {lines.length > 0 && (
        <>
          {/* Always in sight while the list grows. */}
          <a className="button wide primary next" href="#trips"><b aria-hidden="true">{lines.length}</b>{t('seeTrips')}</a>
          <p><a className="button wide" href="#shop">{t('startShopping')}</a></p>
        </>
      )}
      <LatestPrices limit={4} onPick={id => { location.hash = `prices/${id}`; }} />
      {lines.length === 0 && <p><a className="button wide primary" href="#shop"><Icon name="plus" />{t('addPaid')}</a></p>}
      <a className="button row" href="#prices">{t('allPrices')}</a>
    </>
  );
}

/** One short row, until it is tapped. */
function ListLine({ line, lowest, fold, onRemove }: { line: Line; lowest?: Price; fold: ReturnType<ReturnType<typeof useOpenLine>['fold']>; onRemove: () => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const perUnit = usePerUnit();
  const change = (part: Partial<Line>) =>
    updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === line.id ? { ...x, ...part } : x) }));
  // The planned place may not sell the other kind or unit.
  const changeWhat = (part: Partial<Line>) => change(line.ticked ? part : { ...part, placeId: null });

  return (
    <li>
      <fieldset className="line" aria-label={itemLabel(c, lang, line.itemId, null)}>
        <details {...fold}>
          <summary>
            <strong className="name">{itemLabel(c, lang, line.itemId, line.kindId)}</strong>
            <span>{amountText(t, line.wanted, line.unit)}</span>
            {line.placeId ? <span className="small">{t('buyAt', { place: placeLabel(c.places, line.placeId) })}</span>
              : lowest && <span className="small">{t('from', { price: perUnit(unitPrice(lowest), lowest.unit) })}</span>}
          </summary>
          <div className="actions">
            {/* An unclear amount keeps the last good one. */}
            <NumberField label={t('howMuch')} bad={t('badAmount')} text={String(line.wanted)} read={readAmount}
              onChange={wanted => { if (wanted !== null) change({ wanted }); }} />
            <UnitField line={line} onChange={changeWhat} />
            <KindField line={line} onChange={changeWhat} />
          </div>
          <AddNames itemId={line.itemId} kindId={line.kindId} />
          {line.placeId && <StallPhoto placeId={line.placeId} />}
        </details>
        <button type="button" className="remove" aria-label={t('remove')} onClick={onRemove}><Icon name="remove" /></button>
      </fieldset>
    </li>
  );
}
