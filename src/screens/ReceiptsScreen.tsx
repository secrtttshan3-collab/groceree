import { useState } from 'react';
import { BoughtFields, perUnit, SaveBought, usePerUnit } from '../components/Bought';
import { CompareRuns } from '../components/CompareRuns';
import { Icon } from '../components/Icon';
import { Money } from '../components/Money';
import { useShownPrices } from '../components/PriceRow';
import { stampAfter, today, weekStart } from '../core/dates';
import { itemLabel, placeLabel, resolve, stopLabel } from '../core/names';
import { cheaperPrice, unitPrice } from '../core/prices';
import { buyAgain, earlierReceipts, hasUnsavedReceipt, lastPaid, monthTotals, savedSinceLast, total, weekTotal } from '../core/receipts';
import { formatPesos } from '../core/units';
import { useT } from '../i18n';
import { ageText, amountText, dateText, sizeText } from '../i18n/units';
import { update, updateOpenList, useCatalog, useNewId, useStore } from '../store/local';
import type { Line, Price, ShoppingList } from '../types';

const changeReceipt = (id: string, fn: (r: ShoppingList) => ShoppingList) => update(s => ({
  ...s, lists: s.lists.map(l => l.id === id ? { ...fn(l), dirty: true, updatedAt: stampAfter(l.updatedAt) } : l),
}));

export function ReceiptsScreen({ justSaved }: { justSaved?: string }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const held = useStore(s => s.heldCount);
  const unsaved = useStore(s => s.accountId !== null && hasUnsavedReceipt(s)); // without an account, each receipt says so itself
  const receipts = useStore(s => s.lists).filter(l => l.finished)
    .sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const markedWrong = useStore(s => s.reportedIds);
  const prices = useShownPrices().filter(p => !markedWrong?.includes(p.lineId));
  if (!receipts.length) return <p>{t('noReceipts')}</p>;

  const weeks = [...new Set(receipts.map(r => weekStart(r.date)))];
  // The one just finished, even if it was given an earlier date.
  const latest = receipts.reduce((a, b) => Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a);
  const saved = receipts.find(r => r.id === justSaved);
  return (
    <>
      {saved && <Thanks receipt={saved} receipts={receipts} />}
      {unsaved && <p className="banner">{t('notSavedYet')} <a className="button" href="#account">{t('account')}</a></p>}
      {held > 0 && <p className="banner">{t('heldPrices', { n: held })}</p>}
      <Months receipts={receipts} />
      {weeks.map(week => {
        const amount = formatPesos(weekTotal(receipts, week));
        return (
          <section key={week}>
            <h2>{week === weekStart(today()) ? t('thisWeek', { amount }) : t('weekOf', { date: dateText(week, lang), amount })}</h2>
            {receipts.filter(r => weekStart(r.date) === week)
              .map(r => <Receipt key={r.id} receipt={r} receipts={receipts} prices={prices} startOpen={r === latest} />)}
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
  const now = <h2><Money>{t('thisMonth', { amount: formatPesos(months.find(isNow)!.total) })}</Money></h2>;
  const others = months.filter(m => !isNow(m));
  if (!others.length) return <div className="month">{now}</div>;
  const name = (month: string) => new Date(month).toLocaleDateString(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <details className="month">
      <summary>{now}<MonthColumns months={months} day={day} /></summary>
      <ul className="plain">{others.map(m => <li key={m.month}>{`${name(m.month)}: ${formatPesos(m.total)}`}</li>)}</ul>
    </details>
  );
}

const COLUMNS = 6;

/** The last six months, with a gap for one without shopping. The list that unfolds has the amounts. */
function MonthColumns({ months, day }: { months: ReturnType<typeof monthTotals>; day: string }) {
  const lang = useStore(s => s.lang);
  const [year, month] = day.split('-').map(Number);
  const shown = Array.from({ length: COLUMNS }, (_, i) => new Date(Date.UTC(year, month - COLUMNS + i, 1)));
  const totals = shown.map(d => months.find(m => m.month === d.toISOString().slice(0, 7))?.total ?? 0);
  if (totals.filter(Boolean).length < 2) return null; // one column says nothing
  const most = Math.max(...totals);
  return (
    <span className="columns" aria-hidden="true">
      {shown.map((d, i) => <span key={i}><i style={{ height: `${totals[i] / most * 100}%` }} />{d.toLocaleDateString(lang, { month: 'short', timeZone: 'UTC' })}</span>)}
    </span>
  );
}

/** Right after shopping, when sharing means the most. Without an account nothing is shared until the question after signing in. */
function Thanks({ receipt: r, receipts }: { receipt: ShoppingList; receipts: ShoppingList[] }) {
  const t = useT();
  const signedIn = useStore(s => s.accountId !== null);
  const n = r.lines.filter(l => l.bought && l.paid && l.placeId).length;
  const pesos = Math.round(savedSinceLast(receipts, r) / 100);
  return (
    <section className="thanks">
      <h2><Icon name="check" />{t('thanks')}</h2>
      {pesos > 0 && <p><strong className="save">{t('paidLess', { amount: formatPesos(pesos * 100) })}</strong></p>}
      <p role="status">{t(n === 0 ? 'nothingToShare' : r.shared ? 'sharing' : 'canShare', { n })}</p>
      {n > 0 && r.shared && <p className="actions"><a className="button" href="#account">{t('seePoints')}</a></p>}
      {n > 0 && !r.shared && (
        <p className="actions">
          {signedIn
            ? <button type="button" className="primary" onClick={() => changeReceipt(r.id, x => ({ ...x, shared: true }))}>{t('shareMine')}</button>
            : <a className="button primary" href="#account">{t('shareMine')}</a>}
          <a className="button" href="#receipts">{t('notNow')}</a>
        </p>
      )}
    </section>
  );
}

interface ReceiptProps { receipt: ShoppingList; receipts: ShoppingList[]; prices: Price[]; startOpen: boolean }

function Receipt({ receipt: r, receipts, prices, startOpen }: ReceiptProps) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const signedIn = useStore(s => s.accountId !== null);
  const c = useCatalog();
  const [isOpen] = useState(startOpen); // only at first: after that the shopper opens and closes it
  const [wasOpened, setWasOpened] = useState(startOpen); // the lines of sixty receipts take seconds, so each waits for a tap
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
    <details open={isOpen} onToggle={() => setWasOpened(true)}>
      <summary className="sum">
        <strong className="date">{dateText(r.date, lang)}</strong>
        <strong className="tag"><Money>{t('totalIs', { amount: formatPesos(total(r)) })}</Money></strong>
        {stops && <span className="full">{stops}</span>}
      </summary>
      {wasOpened && (mode === 'edit' ? <EditReceipt receipt={r} onClose={() => setMode(null)} /> : (
        <>
          <div className="paper"><ul className="plain">{r.lines.map(l => <ReceiptLine key={l.id} line={l} last={lastPaid(receipts, l, r)} date={r.date} prices={prices} />)}</ul></div>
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
          ) : <p className="banner">{t('onlyOnPhone')} {t('signInHelps')} <a className="button" href="#account">{t('account')}</a></p>}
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
      ))}
    </details>
  );
}

function ReceiptLine({ line: l, last, date, prices }: { line: Line; last: number | null; date: string; prices: Price[] }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const priceText = usePerUnit();
  const price = perUnit(l);
  const day = today();
  const itemId = resolve(l.itemId, c.items);
  const item = c.items.find(i => i.id === itemId);
  const now = { ...l, itemId, kindId: l.kindId && resolve(l.kindId, c.kinds), placeId: l.placeId && resolve(l.placeId, c.places) };
  const tip = item && cheaperPrice(prices, now, date, item.type, day);
  const place = tip && placeLabel(c.places, tip.price.placeId);
  return (
    <li className="entry">
      <div className="cost">
        <span><strong>{itemLabel(c, lang, l.itemId, l.kindId)}</strong>, {amountText(t, l.bought ?? l.wanted, l.unit)}</span>{' '}
        <strong>{l.paid === null ? t('blankPrice') : formatPesos(l.paid)}</strong>
      </div>
      {price !== null && <div>{priceText(price, l.unit)}{last !== null && ` (${t('lastTime', { price: priceText(last, l.unit) })})`}</div>}
      {l.placeId && <div>{placeLabel(c.places, l.placeId)}</div>}
      {tip && place && (
        <div>
          {tip.saves !== null ? t('nextTime', { amount: formatPesos(tip.saves), place }) : t('similarAt', {
            place, name: itemLabel(c, lang, tip.price.itemId, tip.price.kindId), price: priceText(unitPrice(tip.price), tip.price.unit),
          })} ({sizeText(t, tip.price)}, {ageText(t, tip.price, day)})
        </div>
      )}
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
