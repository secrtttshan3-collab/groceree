import { useRef, useState } from 'react';
import { itemLabel, plain, resolve, searchItems, similar } from '../core/names';
import { useT } from '../i18n';
import { update, useCatalog, useStore } from '../store/local';
import type { Item, ItemType, Lang, Unit } from '../types';

const LANGS: Lang[] = ['en', 'fil', 'ceb'];
const TYPES: [ItemType, 'typeFresh' | 'typePackaged' | 'typeService', Unit][] =
  [['fresh', 'typeFresh', 'kg'], ['packaged', 'typePackaged', 'piece'], ['service', 'typeService', 'visit']];

export function ItemPicker({ onPick }: { onPick: (itemId: string, kindId: string | null) => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const [query, setQuery] = useState('');
  const box = useRef<HTMLInputElement>(null);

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
  const found = typed ? searchItems(query, choices) : [];
  const close = new Set(similar(query, choices.map(x => ({ id: x.id, texts: [...Object.values(x.names), ...x.aliases] }))));
  const alike = choices.filter(x => close.has(x.id) && !found.includes(x));
  const exists = found.some(x => [...Object.values(x.names), ...x.aliases].some(n => plain(n) === typed));

  const pick = (itemId: string, kindId: string | null) => {
    onPick(itemId, kindId);
    setQuery('');
    box.current?.focus();
  };
  const addNew = (type: ItemType, usualUnit: Unit) => {
    const item: Item = { id: crypto.randomUUID(), names: { [lang]: query.trim().replace(/\s+/g, ' ') }, aliases: [], type, usualUnit, mergedInto: null, hidden: false };
    update(s => ({ ...s, newItems: [...s.newItems, item] }));
    pick(item.id, null);
  };
  const buttons = (rows: typeof choices) => (
    <ul className="plain">
      {rows.map(x => (
        <li key={x.id}><button type="button" className="wide" onClick={() => pick(x.itemId, x.kindId)}>{itemLabel(c, lang, x.itemId, x.kindId)}</button></li>
      ))}
    </ul>
  );

  return (
    <div>
      <label className="field">{t('addItem')}
        <input ref={box} type="search" autoComplete="off" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      {found.length > 0 && buttons(found)}
      {alike.length > 0 && <><p>{t('didYouMean')}</p>{buttons(alike)}</>}
      {typed && !exists && (
        <fieldset>
          <legend>{t('addNew', { name: query.trim() })}</legend>
          <div className="actions">
            {TYPES.map(([type, key, unit]) => <button key={type} type="button" onClick={() => addNew(type, unit)}>{t(key)}</button>)}
          </div>
        </fieldset>
      )}
    </div>
  );
}
