import { useEffect, useRef, useSyncExternalStore } from 'react';
import { FirstLoad } from './components/FirstLoad';
import { InstallHint } from './components/InstallHint';
import { useT, type Key } from './i18n';
import { AccountScreen } from './screens/AccountScreen';
import { ListScreen } from './screens/ListScreen';
import { MapScreen } from './screens/MapScreen';
import { OwnerScreen } from './screens/OwnerScreen';
import { PricesScreen } from './screens/PricesScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { ReceiptsScreen } from './screens/ReceiptsScreen';
import { ShopScreen } from './screens/ShopScreen';
import { TripsScreen } from './screens/TripsScreen';
import { saveFailed, update, useStore } from './store/local';
import type { Remote } from './store/remote';
import type { Lang } from './types';

const TABS = [['list', 'tabList'], ['prices', 'tabPrices'], ['map', 'tabMap'], ['receipts', 'tabReceipts']] as const;
const OTHER_PAGES: Record<string, Key> = { account: 'account', trips: 'tripsTitle', shop: 'shopTitle', privacy: 'privacyTitle', owner: 'ownerTitle' };
const NEEDS_CATALOG = ['list', 'trips', 'shop', 'prices', 'map', 'receipts'];
const LANGS: [Lang, Key][] = [['en', 'langEn'], ['fil', 'langFil'], ['ceb', 'langCeb']];

const onHash = (l: () => void) => {
  window.addEventListener('hashchange', l);
  return () => window.removeEventListener('hashchange', l);
};

export function App({ remote }: { remote: Remote }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const hasCatalog = useStore(s => s.catalog !== null);
  const isNew = useStore(s => s.lists.every(l => !l.lines.length));
  const unsaved = useStore(saveFailed);
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1));
  const page = Object.hasOwn(OTHER_PAGES, hash) ? hash : TABS.find(([id]) => id === hash)?.[0] ?? 'list';
  const title = OTHER_PAGES[page] ?? TABS.find(([id]) => id === page)![1];
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // A new page starts at its top, for eyes and for screen readers.
  useEffect(() => { if (location.hash) heading.current?.focus(); }, [page]);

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
        <h1 ref={heading} tabIndex={-1}>{t(title)}</h1>
        {page === 'list' && isNew && <><p><strong>{t('pitch')}</strong></p><p>{t('pitchMore')}</p></>}
        {page === 'list' && <InstallHint />}
        {NEEDS_CATALOG.includes(page) && !hasCatalog && <FirstLoad remote={remote} />}
        {page === 'list' && hasCatalog && <ListScreen />}
        {page === 'trips' && hasCatalog && <TripsScreen />}
        {page === 'shop' && hasCatalog && <ShopScreen />}
        {page === 'prices' && hasCatalog && <PricesScreen remote={remote} />}
        {page === 'map' && hasCatalog && <MapScreen remote={remote} />}
        {page === 'receipts' && hasCatalog && <ReceiptsScreen />}
        {page === 'account' && <AccountScreen remote={remote} />}
        {page === 'privacy' && <PrivacyScreen />}
        {page === 'owner' && <OwnerScreen remote={remote} />}
      </main>
      <nav>
        {TABS.map(([id, key]) => (
          <a key={id} className="button" href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{t(key)}</a>
        ))}
      </nav>
    </>
  );
}
