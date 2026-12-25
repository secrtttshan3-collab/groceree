import { useState } from 'react';
import { BoughtFields, perUnit, SaveBought, usePerUnit } from '../components/Bought';
import { CompareRuns } from '../components/CompareRuns';
import { stampAfter, today, weekStart } from '../core/dates';
import { itemLabel, placeLabel, stopLabel } from '../core/names';
import { buyAgain, earlierReceipts, hasUnsavedReceipt, lastPaid, monthTotals, total, weekTotal } from '../core/receipts';
import { formatPesos } from '../core/units';
import { useT } from '../i18n';
import { amountText, dateText } from '../i18n/units';
import { update, updateOpenList, useCatalog, useNewId, useStore } from '../store/local';
import type { Line, ShoppingList } from '../types';

const changeReceipt = (id: string, fn: (r: ShoppingList) => ShoppingList) => update(s => ({
  ...s, lists: s.lists.map(l => l.id === id ? { ...fn(l), dirty: true, updatedAt: stampAfter(l.updatedAt) } : l),
}));

export function ReceiptsScreen() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const held = useStore(s => s.heldCount);
  const unsaved = useStore(s => s.accountId !== null && hasUnsavedReceipt(s)); // without an account, each receipt says so itself
  const receipts = useStore(s => s.lists).filter(l => l.finished)
    .sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  if (!receipts.length) return <p>{t('noReceipts')}</p>;

  const weeks = [...new Set(receipts.map(r => weekStart(r.date)))];
  // The one just finished, even if it was given an earlier date.
  const latest = receipts.reduce((a, b) => Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a);
  return (
    <>
      {unsaved && <p className="banner">{t('notSavedYet')} <a className="button" href="#account">{t('account')}</a></p>}
      {held > 0 && <p className="banner">{t('heldPrices', { n: held })}</p>}
      <Months receipts={receipts} />
      {weeks.map(week => {
        const amount = formatPesos(weekTotal(receipts, week));
        return (
          <section key={week}>
            <h2>{week === weekStart(today()) ? t('thisWeek', { amount }) : t('weekOf', { date: dateText(week, lang), amount })}</h2>
            {receipts.filter(r => weekStart(r.date) === week)
              .map(r => <Receipt key={r.id} receipt={r} receipts={receipts} startOpen={r === latest} />)}
          </section>
        );
      })}
    </>
  );
}

function Months({ receipts }: { receipts: ShoppingList[] }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const day = today();
  const isNow = (m: { month: string }) => day.startsWith(m.month);
  const months = monthTotals(receipts, day);
  const now = <strong>{t('thisMonth', { amount: formatPesos(months.find(isNow)!.total) })}</strong>;
  const others = months.filter(m => !isNow(m));
  if (!others.length) return <p>{now}</p>;
  const name = (month: string) => new Date(month).toLocaleDateString(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <details>
      <summary>{now}</summary>
      <ul className="plain">{others.map(m => <li key={m.month}>{`${name(m.month)}: ${formatPesos(m.total)}`}</li>)}</ul>
    </details>
  );
}

function Receipt({ receipt: r, receipts, startOpen }: { receipt: ShoppingList; receipts: ShoppingList[]; startOpen: boolean }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const signedIn = useStore(s => s.accountId !== null);
  const c = useCatalog();
  const [isOpen] = useState(startOpen); // only at first: after that the shopper opens and closes it
  const [isComparing, setIsComparing] = useState(startOpen); // on tap for the others: a picker in each would be slow
  const earlier = earlierReceipts(receipts, r);
  const [mode, setMode] = useState<'edit' | 'delete' | null>(null);
  const stops = [...new Set(r.lines.flatMap(l => l.placeId ? [stopLabel(c, l.placeId)] : []))].join(', ');
  const again = () => {
    updateOpenList(l => buyAgain(l, r, c));
    location.hash = 'list';
  };
  const remove = () => update(s => ({ ...s, lists: s.lists.filter(l => l.id !== r.id), deletedListIds: [...s.deletedListIds, r.id] }));

  return (
    <details open={isOpen}>
      <summary>
        <strong>{dateText(r.date, lang)}</strong>
        {stops && <span>{stops}</span>}
        <strong>{t('totalIs', { amount: formatPesos(total(r)) })}</strong>
      </summary>
      {mode === 'edit' ? <EditReceipt receipt={r} onClose={() => setMode(null)} /> : (
        <>
          <ul className="plain">{r.lines.map(l => <ReceiptLine key={l.id} line={l} last={lastPaid(receipts, l, r)} />)}</ul>
          {earlier.length > 0 && (isComparing ? <CompareRuns receipt={r} earlier={earlier} />
            : <button type="button" onClick={() => setIsComparing(true)}>{t('compareRuns')}</button>)}
          <p>{t('personalRecord')}</p>
          {signedIn ? (
            <>
              <label className="check">
                <input type="checkbox" checked={r.shared} onChange={e => changeReceipt(r.id, x => ({ ...x, shared: e.target.checked }))} />
                <span>{t('shareYes')}</span>
              </label>
              <p>{t('shareHelp')}</p>
            </>
          ) : <p className="banner">{t('onlyOnPhone')} <a className="button" href="#account">{t('account')}</a></p>}
          {mode === 'delete' && <p role="alert">{t('deleteReceiptText')}</p>}
          <p className="actions">
            {mode === 'delete' ? <>
              <button type="button" onClick={() => setMode(null)}>{t('cancel')}</button>
              <button type="button" onClick={remove}>{t('deleteYes')}</button>
            </> : <>
              <button type="button" onClick={again}>{t('buyAgain')}</button>
              <button type="button" onClick={() => setMode('edit')}>{t('fixReceipt')}</button>
              <button type="button" onClick={() => setMode('delete')}>{t('deleteReceipt')}</button>
            </>}
          </p>
        </>
      )}
    </details>
  );
}

function ReceiptLine({ line: l, last }: { line: Line; last: number | null }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const priceText = usePerUnit();
  const price = perUnit(l);
  return (
    <li className="entry">
      <strong>{itemLabel(c, lang, l.itemId, l.kindId)}</strong>, {amountText(t, l.bought ?? l.wanted, l.unit)}:{' '}
      <strong>{l.paid === null ? t('blankPrice') : formatPesos(l.paid)}</strong>
      {price !== null && <div>{priceText(price, l.unit)}{last !== null && ` (${t('lastTime', { price: priceText(last, l.unit) })})`}</div>}
      {l.placeId && <div>{placeLabel(c.places, l.placeId)}</div>}
    </li>
  );
}

/** Saved with a button, not as it is typed: a half-typed price must not be shared. */
function EditReceipt({ receipt: r, onClose }: { receipt: ShoppingList; onClose: () => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  // Only what was changed, because a sync can give the rest new ids meanwhile. null: removed.
  const [edits, setEdits] = useState<Record<string, Partial<Line> | null>>({});
  const [picked, setPicked] = useState('');
  const date = picked || r.date;
  // A sync can also give a new id to a stall or kind picked here.
  const now = useNewId();
  const apply = (lines: Line[]) => lines.flatMap(l => {
    if (edits[l.id] === null) return [];
    const x = { ...l, ...edits[l.id] };
    return [{ ...x, kindId: x.kindId && now(x.kindId), placeId: x.placeId && now(x.placeId) }];
  });
  const lines = apply(r.lines);
  const save = () => {
    changeReceipt(r.id, x => ({ ...x, date, lines: apply(x.lines) }));
    onClose();
  };
  return (
    <SaveBought lines={lines} date={date} onDate={setPicked} label={t('saveNames')} onSave={save}>
      <ul className="plain">
        {lines.map(l => (
          <li key={l.id}>
            <fieldset>
              <legend>{itemLabel(c, lang, l.itemId, l.kindId)}</legend>
              <BoughtFields line={l} onChange={part => setEdits(e => ({ ...e, [l.id]: { ...e[l.id], ...part } }))} />
              <button type="button" onClick={() => setEdits(e => ({ ...e, [l.id]: null }))}>{t('remove')}</button>
            </fieldset>
          </li>
        ))}
      </ul>
      <p><button type="button" onClick={onClose}>{t('cancel')}</button></p>
    </SaveBought>
  );
}
