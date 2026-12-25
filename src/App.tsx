import { useEffect, useSyncExternalStore } from 'react';
import { InstallHint } from './components/InstallHint';
import { useT, type Key } from './i18n';
import { saveFailed, update, useStore } from './store/local';
import type { Lang } from './types';

const TABS = [['list', 'tabList'], ['prices', 'tabPrices'], ['map', 'tabMap'], ['receipts', 'tabReceipts']] as const;
const LANGS: [Lang, Key][] = [['en', 'langEn'], ['fil', 'langFil'], ['ceb', 'langCeb']];

const onHash = (l: () => void) => {
  window.addEventListener('hashchange', l);
  return () => window.removeEventListener('hashchange', l);
};

export function App() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const unsaved = useStore(saveFailed);
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1));
  const page = hash === 'account' ? hash : TABS.find(([id]) => id === hash)?.[0] ?? 'list';
  const title: Key = TABS.find(([id]) => id === page)?.[1] ?? 'account';

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return (
    <>
      <header>
        <strong>{t('appName')}</strong>
        <a className="button" href="#account" aria-current={page === 'account' ? 'page' : undefined}>{t('account')}</a>
        <div role="group" aria-label={t('language')}>
          {LANGS.map(([id, key]) => (
            <button key={id} type="button" lang={id} aria-pressed={lang === id}
              onClick={() => update(s => ({ ...s, lang: id }))}>{t(key)}</button>
          ))}
        </div>
      </header>
      {unsaved && <p role="alert" className="banner">{t('saveFailed')}</p>}
      <main>
        <h1>{t(title)}</h1>
        {page === 'list' && <InstallHint />}
      </main>
      <nav>
        {TABS.map(([id, key]) => (
          <a key={id} className="button" href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{t(key)}</a>
        ))}
      </nav>
    </>
  );
}
