import { useState } from 'react';
import { itemLabel } from '../core/names';
import { total } from '../core/receipts';
import { compareRuns, type RunItem } from '../core/runs';
import { formatPesos, sizeVaries, unitType } from '../core/units';
import { useT } from '../i18n';
import { dateText } from '../i18n/units';
import { useCatalog, useStore } from '../store/local';
import type { ShoppingList } from '../types';
import { usePerUnit } from './Bought';

/** Why this receipt cost more or less than an earlier one. `earlier` is never empty. */
export function CompareRuns({ receipt, earlier }: { receipt: ShoppingList; earlier: ShoppingList[] }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const priceText = usePerUnit();
  const [picked, setPicked] = useState('');
  const before = earlier.find(r => r.id === picked) ?? earlier[0]; // the picked one may be deleted later
  const r = compareRuns(receipt, before, c);

  const amount = formatPesos(Math.abs(r.diff));
  const parts = ([['byAmounts', r.amounts], ['byItems', r.items], ['byPrices', r.prices]] as const).filter(([, centavos]) => centavos !== 0);
  const label = (x: RunItem) => itemLabel(c, lang, x.itemId, x.kindId);
  const onEach = new Set(r.onlyBefore.map(label).filter(name => r.onlyNow.some(x => label(x) === name))); // by the kilo once, by the pile the other time
  const name = (x: RunItem) => onEach.has(label(x)) ? `${label(x)} (${t(`by_${unitType(x.unit)}`).toLowerCase()})` : label(x);
  const names = (rows: RunItem[]) => [...new Set(rows.map(name))].join('; ');
  const groups = ([['onlyNow', r.onlyNow], ['onlyBefore', r.onlyBefore], ['notCounted', r.notCounted]] as const).filter(([, rows]) => rows.length);
  return (
    <section>
      <label>{t('compareWith')}
        <select value={before.id} onChange={e => setPicked(e.target.value)}>
          {earlier.map(x => <option key={x.id} value={x.id}>{`${dateText(x.date, lang)}: ${formatPesos(total(x))}`}</option>)}
        </select>
      </label>
      {r.counted && <p role="status"><strong className={r.diff < 0 ? 'save' : undefined}>{r.diff === 0 ? t('spentSame') : t(r.diff > 0 ? 'spentMore' : 'spentLess', { amount })}</strong></p>}
      {parts.length > 0 && (
        <ul>
          {parts.map(([key, centavos]) => (
            <li key={key}>{t(key, { change: t(centavos > 0 ? 'moreBy' : 'lessBy', { amount: formatPesos(Math.abs(centavos)) }) })}</li>
          ))}
        </ul>
      )}
      {r.changed.map(x => (
        <p key={JSON.stringify([x.itemId, x.kindId, x.unit])}>
          {t('priceWas', { name: name(x), price: priceText(x.now, x.unit), before: priceText(x.before, x.unit) })}
          {sizeVaries(x.unit) && `, ${t('sizesVary')}`}
        </p>
      ))}
      {groups.map(([key, rows]) => <p key={key}>{t(key, { names: names(rows) })}</p>)}
    </section>
  );
}
