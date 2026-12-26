import { useState } from 'react';
import { nameOf } from '../core/names';
import { useT } from '../i18n';
import { update, useCatalog, useStore } from '../store/local';
import type { Item, Kind, Names, NewName } from '../types';
import { focusOnce } from './ItemPicker';
import { LANGS, NamesForm } from './NamesForm';

/** A way to name the item and its kind in the languages that have no name for it yet. */
export function AddNames({ itemId, kindId }: { itemId: string; kindId: string | null }) {
  const c = useCatalog();
  const [item, kind] = [c.items.find(i => i.id === itemId), c.kinds.find(k => k.id === kindId)];
  // Keys, so that what is typed for one is never saved for another.
  return (
    <>
      {item && <AddName key={item.id} type="item" row={item} />}
      {kind && <AddName key={kind.id} type="kind" row={kind} />}
    </>
  );
}

function AddName({ type, row }: { type: NewName['type']; row: Item | Kind }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const signedIn = useStore(s => s.accountId !== null);
  const [open, setOpen] = useState<boolean | null>(null); // false: closed again, so the button gets the focus back
  const [saved, setSaved] = useState(false);
  const missing = LANGS.filter(([l]) => !row.names[l]);
  const save = (names: Names) => {
    update(s => ({ ...s, newNames: [...s.newNames, { type, id: row.id, names }] }));
    setOpen(null);
    setSaved(true);
  };
  return (
    <>
      {saved && <p role="status" ref={focusOnce} tabIndex={-1}>{t(signedIn ? 'nameSaved' : 'nameOnPhone')}</p>}
      {missing.length > 0 && !row.hidden && (open
        ? <NamesForm fields={missing} start={{}} note="mayLeaveBlank" onSave={save} onCancel={() => setOpen(false)} />
        : <button type="button" className="quiet" ref={open === false ? focusOnce : undefined} onClick={() => { setOpen(true); setSaved(false); }}>
            {t('addNames', { name: nameOf(row.names, lang) })}
          </button>)}
    </>
  );
}
