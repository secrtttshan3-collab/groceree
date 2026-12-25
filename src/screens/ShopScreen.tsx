import { BoughtFields, SaveBought } from '../components/Bought';
import { AddLine } from '../components/ItemPicker';
import { stampAfter, today } from '../core/dates';
import { itemLabel, placeLabel, stopLabel } from '../core/names';
import { finish, openList } from '../core/receipts';
import { useT } from '../i18n';
import { amountText } from '../i18n/units';
import { update, updateOpenList, useCatalog, useStore } from '../store/local';
import type { Line } from '../types';

export function ShopScreen() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const { lines } = openList(useStore(s => s));
  const date = useStore(s => s.shopDate) ?? today();
  const stops = lines.map(l => l.placeId && stopLabel(c, l.placeId));

  const change = (id: string, part: Partial<Line>) =>
    updateOpenList(l => ({ ...l, lines: l.lines.map(x => x.id === id ? { ...x, ...part } : x) }));
  const save = () => {
    update(s => {
      const open = openList(s);
      if (!open.lines.some(l => l.ticked)) return s; // already finished, in another tab
      const { receipt, next } = finish(open, s.accountId !== null, new Date());
      // Something unticked again was not bought after all.
      const left = { ...next, updatedAt: stampAfter(open.updatedAt), lines: next.lines.map(l => ({ ...l, bought: null, paid: null })) };
      return { ...s, shopDate: undefined, lists: [...s.lists.map(l => l.id === left.id ? left : l), { ...receipt, date }] };
    });
    location.hash = 'receipts';
  };

  return (
    <>
      <a className="button" href="#list">{t('backToList')}</a>
      <p>{t('shopHelp')}</p>
      <SaveBought lines={lines.filter(l => l.ticked)} label={t('finish')} onSave={save}
        date={date} onDate={text => update(s => ({ ...s, shopDate: text || undefined }))}>
        <ul className="plain">
          {/* One flat list, so a line keeps its place and what is being typed when its stall changes. */}
          {lines.map((l, i) => (
            <li key={l.id}>
              {(i === 0 || stops[i] !== stops[i - 1]) && <h2>{stops[i] ?? t('noPlaceYet')}</h2>}
              <fieldset aria-label={itemLabel(c, lang, l.itemId, l.kindId)}>
                <label className="check">
                  <input type="checkbox" checked={l.ticked}
                    onChange={e => change(l.id, { ticked: e.target.checked, bought: l.bought ?? l.wanted })} />
                  <span>{itemLabel(c, lang, l.itemId, l.kindId)}, {amountText(t, l.wanted, l.unit)}</span>
                </label>
                {l.ticked ? <BoughtFields line={l} onChange={part => change(l.id, part)} />
                  : l.placeId && <p>{t('buyAt', { place: placeLabel(c.places, l.placeId) })}</p>}
              </fieldset>
            </li>
          ))}
        </ul>
        <AddLine part={{ ticked: true }} />
      </SaveBought>
    </>
  );
}
