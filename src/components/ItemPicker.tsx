import { useEffect, useRef, useState } from 'react';
import { itemLabel, plain, resolve, searchItems, similar } from '../core/names';
import { useT } from '../i18n';
import { addLine, update, useCatalog, useStore } from '../store/local';
import type { Item, ItemType, Kind, Lang, Line, Unit } from '../types';

const LANGS: Lang[] = ['en', 'fil', 'ceb'];
const TYPES: [ItemType, 'typeFresh' | 'typePackaged' | 'typeService', Unit][] =
  [['fresh', 'typeFresh', 'kg'], ['packaged', 'typePackaged', 'piece'], ['service', 'typeService', 'visit']];

const focusOnce = (el: HTMLElement | null) => el?.focus(); // outside the component, so React calls it only when the element appears

/** "pork cheek" is the cheek, once we know it is pork. */
function withoutItem(name: string, item: Item): string {
  const words = name.split(' ');
  for (const n of [...Object.values(item.names), ...item.aliases]) {
    const count = plain(n).split(' ').length;
    if (words.length > count && plain(words.slice(0, count).join(' ')) === plain(n)) return words.slice(count).join(' ');
  }
  return name;
}

/** Puts what is picked on the open list and says so. */
export function AddLine({ part }: { part?: Partial<Line> }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const [added, setAdded] = useState<[string, string | null] | null>(null);
  return (
    <>
      <ItemPicker onPick={(itemId, kindId) => { addLine(itemId, kindId, part); setAdded([itemId, kindId]); }} />
      <p role="status">{added && t('itemAdded', { name: itemLabel(c, lang, ...added) })}</p>
    </>
  );
}

export function ItemPicker({ onPick }: { onPick: (itemId: string, kindId: string | null) => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const [query, setQuery] = useState('');
  const [newKind, setNewKind] = useState<{ name: string; item?: Item } | null>(null); // waits for its item, then for a yes
  const box = useRef<HTMLInputElement>(null);
  const hadKind = useRef(false);
  useEffect(() => {
    if (hadKind.current && !newKind) box.current?.focus();
    hadKind.current = newKind !== null;
  }, [newKind]);

  const isShown = (x: { hidden: boolean; mergedInto: string | null }) => !x.hidden && !x.mergedInto;
  const items = c.items.filter(isShown);
  const choices = [
    ...items.map(i => ({ ...i, itemId: i.id, kindId: null as string | null })),
    ...c.kinds.filter(isShown).map(k => ({ ...k, itemId: resolve(k.itemId, c.items), kindId: k.id as string | null }))
      .filter(k => items.some(i => i.id === k.itemId))
      // "pork belly" is how people ask for the belly of the pork
      .map(k => ({ ...k, aliases: LANGS.map(l => itemLabel(c, l, k.itemId, k.kindId).replace(', ', ' ')) })),
  ];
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
  const addKind = (item: Item, kindName: string) => {
    const kind: Kind = { id: crypto.randomUUID(), itemId: item.id, names: { [lang]: kindName }, mergedInto: null, hidden: false };
    update(s => ({ ...s, newKinds: [...s.newKinds, kind] }));
    pick(item.id, kind.id);
  };
  const kindsLike = (item: Item, kindName: string) => {
    const kinds = choices.filter(x => x.kindId && x.itemId === item.id);
    const ids = similar(kindName, kinds.map(k => ({ id: k.id, texts: Object.values(k.names) })));
    return kinds.filter(k => ids.includes(k.id));
  };
  const chooseItem = (item: Item, full: string) => {
    const kindName = withoutItem(full, item);
    if (kindsLike(item, kindName).length) setNewKind({ name: kindName, item });
    else addKind(item, kindName);
  };

  const buttons = (rows: typeof choices) => (
    <ul className="plain">
      {rows.map(x => (
        <li key={x.id}><button type="button" className="wide" onClick={() => pick(x.itemId, x.kindId)}>{itemLabel(c, lang, x.itemId, x.kindId)}</button></li>
      ))}
    </ul>
  );
  const cancel = <button type="button" onClick={reset}>{t('cancel')}</button>;

  if (newKind?.item) {
    const { item, name: kindName } = newKind;
    const like = kindsLike(item, kindName);
    const exists = like.some(k => Object.values(k.names).some(n => plain(n) === plain(kindName)));
    return (
      <fieldset>
        <legend ref={focusOnce} tabIndex={-1}>{t('didYouMean')}</legend>
        {buttons(like)}
        <div className="actions">
          {!exists && (
            <button type="button" onClick={() => addKind(item, kindName)}>
              {t('addKind', { name: kindName, item: itemLabel(c, lang, item.id, null) })}
            </button>
          )}
          {cancel}
        </div>
      </fieldset>
    );
  }

  if (newKind) {
    const likely = similar(newKind.name, items.map(i => ({ id: i.id, texts: [...Object.values(i.names), ...i.aliases] })));
    const rows = typed ? searchItems(query, items) : items.filter(i => likely.includes(i.id));
    return (
      <div>
        <label className="field">{t('kindOf', { name: newKind.name })}
          <input ref={focusOnce} type="search" autoComplete="off" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <ul className="plain">
          {rows.map(i => (
            <li key={i.id}><button type="button" className="wide" onClick={() => chooseItem(i, newKind.name)}>{itemLabel(c, lang, i.id, null)}</button></li>
          ))}
        </ul>
        {cancel}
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
  const kindButton = <button type="button" onClick={() => { setNewKind({ name }); setQuery(''); }}>{t('isKind')}</button>;
  return (
    <div>
      <label className="field">{t('addItem')}
        <input ref={box} type="search" autoComplete="off" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      {found.length > 0 && buttons(found)}
      {alike.length > 0 && <><p>{t('didYouMean')}</p>{buttons(alike)}</>}
      {typed && !exists && (
        <fieldset>
          <legend>{t('addNew', { name })}</legend>
          <div className="actions">
            {TYPES.map(([type, key, unit]) => <button key={type} type="button" onClick={() => addNew(type, unit)}>{t(key)}</button>)}
            {kindButton}
          </div>
        </fieldset>
      )}
      {typed && exists && canBeKind && kindButton}
    </div>
  );
}
