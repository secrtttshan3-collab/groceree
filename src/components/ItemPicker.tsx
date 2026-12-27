import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { itemLabel, plain, resolve, searchable, searchItems, similar } from '../core/names';
import { isListEmpty } from '../core/receipts';
import { useT, type Key } from '../i18n';
import { addLine, update, useCatalog, useNewId, useStore } from '../store/local';
import type { Item, ItemType, Kind, Line, Unit } from '../types';
import { Icon } from './Icon';
import { useShownPrices } from './PriceRow';

const TYPES: [ItemType, 'typeFresh' | 'typePackaged' | 'typeService', Unit][] =
  [['fresh', 'typeFresh', 'kg'], ['packaged', 'typePackaged', 'piece'], ['service', 'typeService', 'visit']];

const COMMON = 6;

export const focusOnce = (el: HTMLElement | null) => el?.focus(); // outside the component, so React calls it only when the element appears

/** "pork cheek" is the cheek, once we know it is pork. "Ganador rice" is Ganador, but "ground pork" is a kind's full name. */
function withoutItem(name: string, item: Item, brand: boolean): string {
  const words = name.split(' ');
  for (const n of [...Object.values(item.names), ...item.aliases]) {
    const count = plain(n).split(' ').length;
    if (words.length <= count) continue;
    if (plain(words.slice(0, count).join(' ')) === plain(n)) return words.slice(count).join(' ');
    if (brand && plain(words.slice(-count).join(' ')) === plain(n)) return words.slice(0, -count).join(' ');
  }
  return name;
}

/** Puts what is picked on the open list and says so. */
export function AddLine({ label, part }: { label: Key; part?: Partial<Line> }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const now = useNewId();
  const [added, setAdded] = useState<[string, string | null] | null>(null);
  const add = (itemId: string, kindId: string | null) => { addLine(itemId, kindId, part); setAdded([itemId, kindId]); };
  const [isFolded] = useState(!useStore(isListEmpty)); // only at first, or the first tap would move what is under the finger
  const common = <CommonItems onPick={add} />;
  return (
    <>
      <ItemPicker label={label} onPick={add}>
        {isFolded ? <details className="more"><summary><strong>{t('commonItems')}</strong></summary>{common}</details> : common}
      </ItemPicker>
      <p role="status">{added && t('itemAdded', { name: itemLabel(c, lang, now(added[0]), added[1] && now(added[1])) })}</p>
    </>
  );
}

/** The items with the most prices, so a first list needs no typing. A tapped one stays in place, or a second tap would add its neighbour. */
function CommonItems({ onPick }: { onPick: (itemId: string, kindId: string | null) => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const lines = useStore(s => s.lists).find(l => !l.finished)?.lines ?? [];
  const listed = new Set(lines.map(l => resolve(l.itemId, c.items)));
  const count = new Map<string, number>();
  for (const p of useShownPrices()) count.set(p.itemId, (count.get(p.itemId) ?? 0) + 1);
  const common = c.items.filter(i => !i.hidden && !i.mergedInto)
    .sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0)).slice(0, COMMON);
  return (
    <ul className="plain picks" aria-label={t('commonItems')}>
      {common.map(({ id }) => (
        <li key={id}>
          <button type="button" disabled={listed.has(id)} onClick={() => onPick(id, null)}>
            {itemLabel(c, lang, id, null)}<Icon name={listed.has(id) ? 'check' : 'plus'} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The children are shown until something is typed. */
export function ItemPicker({ label, onPick, children }: { label: Key; onPick: (itemId: string, kindId: string | null) => void; children?: ReactNode }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const now = useNewId();
  const [query, setQuery] = useState('');
  const [newKind, setNewKind] = useState<{ name: string; brand: boolean; item?: Item } | null>(null); // waits for its item, then for a yes
  const box = useRef<HTMLInputElement>(null);
  const hint = useId();
  const hadKind = useRef(false);
  useEffect(() => {
    // Unless what was picked has opened and taken the focus.
    if (hadKind.current && !newKind && document.activeElement === document.body) box.current?.focus();
    hadKind.current = newKind !== null;
  }, [newKind]);

  const choices = searchable(c);
  const items = c.items.filter(x => !x.hidden && !x.mergedInto);
  const typed = plain(query);
  const name = query.trim().replace(/\s+/g, ' ');

  const reset = () => { setQuery(''); setNewKind(null); };
  const pick = (itemId: string, kindId: string | null) => {
    onPick(itemId, kindId);
    reset();
    box.current?.focus();
  };
  const addNew = (type: ItemType, usualUnit: Unit) => {
    const item: Item = { id: crypto.randomUUID(), names: { [lang]: name }, aliases: [], type, usualUnit, mergedInto: null, hidden: false };
    update(s => ({ ...s, newItems: [...s.newItems, item] }));
    pick(item.id, null);
  };
  const addKind = (item: Item, kindName: string, brand: boolean) => {
    const names = brand ? { en: kindName, fil: kindName, ceb: kindName } : { [lang]: kindName }; // a brand is not translated
    const kind: Kind = { id: crypto.randomUUID(), itemId: item.id, names, mergedInto: null, hidden: false };
    update(s => ({ ...s, newKinds: [...s.newKinds, kind] }));
    pick(item.id, kind.id);
  };
  const kindsLike = (item: Item, kindName: string) => {
    const kinds = choices.filter(x => x.kindId && x.itemId === item.id);
    const ids = similar(kindName, kinds.map(k => ({ id: k.id, texts: Object.values(k.names) })));
    return kinds.filter(k => ids.includes(k.id));
  };
  const chooseItem = (item: Item, full: string, brand: boolean) => {
    const kindName = withoutItem(full, item, brand);
    if (kindsLike(item, kindName).length) setNewKind({ name: kindName, brand, item });
    else addKind(item, kindName, brand);
  };

  const buttons = (rows: typeof choices) => (
    <ul className="plain rows">
      {rows.map(x => (
        <li key={x.id}><button type="button" className="row" onClick={() => pick(x.itemId, x.kindId)}>{itemLabel(c, lang, x.itemId, x.kindId)}</button></li>
      ))}
    </ul>
  );
  const cancel = <button type="button" onClick={reset}>{t('cancel')}</button>;

  if (newKind?.item) {
    const { name: kindName, brand } = newKind;
    const itemId = resolve(now(newKind.item.id), c.items); // a sync can change it while this question is open
    const item = c.items.find(i => i.id === itemId) ?? newKind.item;
    const like = kindsLike(item, kindName);
    const exists = like.some(k => Object.values(k.names).some(n => plain(n) === plain(kindName)));
    return (
      <fieldset>
        <legend ref={focusOnce} tabIndex={-1}>{t('didYouMean')}</legend>
        {buttons(like)}
        <div className="actions">
          {!exists && (
            <button type="button" onClick={() => addKind(item, kindName, brand)}>
              {t(brand ? 'addBrand' : 'addKind', { name: kindName, item: itemLabel(c, lang, item.id, null) })}
            </button>
          )}
          {cancel}
        </div>
      </fieldset>
    );
  }

  if (newKind) {
    const { name: kindName, brand } = newKind;
    const likely = similar(kindName, items.map(i => ({ id: i.id, texts: [...Object.values(i.names), ...i.aliases] })));
    const isLikely = (i: Item) => likely.includes(i.id);
    const rows = typed ? searchItems(query, items)
      : [...items.filter(isLikely), ...items.filter(i => brand && i.type === 'packaged' && !isLikely(i))]; // a brand's name seldom says what it is
    return (
      <div>
        <label className="field">{t(brand ? 'brandOf' : 'kindOf', { name: kindName })}
          <input ref={focusOnce} type="search" autoComplete="off" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <p className="actions">{cancel}</p>{/* before the list, which can be long */}
        <ul className="plain rows">
          {rows.map(i => (
            <li key={i.id}><button type="button" className="row" onClick={() => chooseItem(i, kindName, brand)}>{itemLabel(c, lang, i.id, null)}</button></li>
          ))}
        </ul>
      </div>
    );
  }

  const found = typed ? searchItems(query, choices) : [];
  const close = new Set(similar(query, choices.map(x => ({ id: x.id, texts: [...Object.values(x.names), ...x.aliases] }))));
  const alike = choices.filter(x => close.has(x.id) && !found.includes(x));
  const isTyped = (names: string[]) => names.some(n => plain(n) === typed);
  const exists = found.some(x => isTyped([...Object.values(x.names), ...x.aliases]));
  // Tuna can have a belly too, so a kind's own name may be used again for another item.
  const canBeKind = !found.some(x => isTyped(x.aliases) || (!x.kindId && isTyped(Object.values(x.names))));
  const kindButtons = (['isBrand', 'isKind'] as const).map(key => (
    <button key={key} type="button" onClick={() => { setNewKind({ name, brand: key === 'isBrand' }); setQuery(''); }}>{t(key)}</button>
  ));
  return (
    <div>
      <label className="field">{t(label)}
        <input ref={box} type="search" autoComplete="off" maxLength={60} aria-describedby={typed ? undefined : hint} value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      {!typed && <><p id={hint} className="small">{t('notListed')}</p>{children}</>}
      {typed && !found.length && !alike.length && <p role="status">{t('nothingFound', { name })}</p>}
      {found.length > 0 && buttons(found)}
      {alike.length > 0 && <><p>{t('didYouMean')}</p>{buttons(alike)}</>}
      {typed && !exists && (
        <fieldset>
          <legend>{t('addNew', { name })}</legend>
          <div className="actions">
            {TYPES.map(([type, key, unit]) => <button key={type} type="button" onClick={() => addNew(type, unit)}>{t(key)}</button>)}
            {kindButtons}
          </div>
        </fieldset>
      )}
      {typed && exists && canBeKind && <div className="actions">{kindButtons}</div>}
    </div>
  );
}
