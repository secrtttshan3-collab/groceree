import { AddNames } from '../components/AddNames';
import { Icon } from '../components/Icon';
import { AddLine } from '../components/ItemPicker';
import { LatestPrices } from '../components/LatestPrices';
import { KindField, NumberField, readAmount, UnitField } from '../components/LineFields';
import { StallPhoto } from '../components/StallPhoto';
import { itemLabel, placeLabel } from '../core/names';
import { openList } from '../core/receipts';
import { useT } from '../i18n';
import { updateOpenList, useCatalog, useStore } from '../store/local';
import type { Line } from '../types';

export function ListScreen() {
  const t = useT();
  const { lines } = openList(useStore(s => s));
  return (
    <>
      <div className="hero"><AddLine label="needItem" /></div>
      {lines.length > 0 && (
        <>
          <ul className="plain">{lines.map(l => <ListLine key={l.id} line={l} />)}</ul>
          {/* Always in sight while the list grows. */}
          <a className="button wide primary next" href="#trips"><b aria-hidden="true">{lines.length}</b>{t('seeTrips')}</a>
          <p><a className="button wide" href="#shop">{t('startShopping')}</a></p>
        </>
      )}
      <LatestPrices limit={4} onPick={id => { location.hash = `prices/${id}`; }} />
      {lines.length === 0 && <p><a className="button wide primary" href="#shop"><Icon name="plus" />{t('addPaid')}</a></p>}
      <p><a className="button wide" href="#prices">{t('allPrices')}</a></p>
    </>
  );
}

function ListLine({ line }: { line: Line }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const change = (part: Partial<Line>) =>
    updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === line.id ? { ...x, ...part } : x) }));
  // The planned place may not sell the other kind or unit.
  const changeWhat = (part: Partial<Line>) => change(line.ticked ? part : { ...part, placeId: null });

  return (
    <li>
      <fieldset className="line">
        <legend>{itemLabel(c, lang, line.itemId, null)}</legend>
        <div className="actions">
          {/* An unclear amount keeps the last good one. */}
          <NumberField label={t('howMuch')} bad={t('badAmount')} text={String(line.wanted)} read={readAmount}
            onChange={wanted => { if (wanted !== null) change({ wanted }); }} />
          <UnitField line={line} onChange={changeWhat} />
          <KindField line={line} onChange={changeWhat} />
          <button type="button" className="quiet" onClick={() => updateOpenList(l => ({ ...l, lines: l.lines.filter(x => x.id !== line.id) }))}>{t('remove')}</button>
        </div>
        <AddNames itemId={line.itemId} kindId={line.kindId} />
        {line.placeId && <><p>{t('buyAt', { place: placeLabel(c.places, line.placeId) })}</p><StallPhoto placeId={line.placeId} /></>}
      </fieldset>
    </li>
  );
}
