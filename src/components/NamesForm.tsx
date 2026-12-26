import { useState, type FormEvent } from 'react';
import { useT, type Key } from '../i18n';
import type { Lang, Names } from '../types';
import { focusOnce } from './ItemPicker';

export const LANGS: [Lang, Key][] = [['en', 'langEn'], ['fil', 'langFil'], ['ceb', 'langCeb']];

export function NamesForm({ fields, start, note, busy = false, onSave, onCancel }: {
  fields: [Lang, Key][]; start: Names; note?: Key; busy?: boolean; onSave: (names: Names) => void; onCancel: () => void;
}) {
  const t = useT();
  const [names, setNames] = useState(start);
  const [blank, setBlank] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const filled = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) as Names;
    if (Object.keys(filled).length) onSave(filled);
    else setBlank(true);
  };
  return (
    <form onSubmit={submit}>
      {fields.map(([lang, key], i) => (
        <label key={lang}>{t(key)}
          <input ref={i ? undefined : focusOnce} value={names[lang] ?? ''} maxLength={60} onChange={e => setNames({ ...names, [lang]: e.target.value })} />
        </label>
      ))}
      {note && <p>{t(note)}</p>}
      {blank && <p role="alert" className="banner">{t('nameNeeded')}</p>}
      <p className="actions">
        <button type="submit" disabled={busy}>{t('saveNames')}</button>
        <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>
      </p>
    </form>
  );
}
