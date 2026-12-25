import { AddLine } from '../components/ItemPicker';
import { KindField, NumberField, readAmount, UnitField } from '../components/LineFields';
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
      <AddLine />
      {lines.length === 0 ? <p>{t('emptyList')}</p> : (
        <>
          <ul className="plain">{lines.map(l => <ListLine key={l.id} line={l} />)}</ul>
          <a className="button wide" href="#trips">{t('seeTrips')}</a>
          <p><a className="button wide" href="#shop">{t('startShopping')}</a></p>
        </>
      )}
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
      <fieldset>
        <legend>{itemLabel(c, lang, line.itemId, null)}</legend>
        <div className="actions">
          {/* An unclear amount keeps the last good one. */}
          <NumberField label={t('howMuch')} bad={t('badAmount')} text={String(line.wanted)} read={readAmount}
            onChange={wanted => { if (wanted !== null) change({ wanted }); }} />
          <UnitField line={line} onChange={changeWhat} />
          <KindField line={line} onChange={changeWhat} />
          <button type="button" onClick={() => updateOpenList(l => ({ ...l, lines: l.lines.filter(x => x.id !== line.id) }))}>{t('remove')}</button>
        </div>
        {line.placeId && <p>{t('buyAt', { place: placeLabel(c.places, line.placeId) })}</p>}
      </fieldset>
    </li>
  );
}
