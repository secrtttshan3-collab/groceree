import { useEffect, useRef, useSyncExternalStore } from 'react';
import { CrashGuard } from './components/CrashGuard';
import { FirstLoad } from './components/FirstLoad';
import { Icon } from './components/Icon';
import { InstallHint } from './components/InstallHint';
import { isListEmpty, openList } from './core/receipts';
import { useT, type Key } from './i18n';
import { AccountScreen } from './screens/AccountScreen';
import { ListScreen } from './screens/ListScreen';
import { MapScreen } from './screens/MapScreen';
import { OwnerScreen } from './screens/OwnerScreen';
import { PricesScreen } from './screens/PricesScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { ReceiptsScreen } from './screens/ReceiptsScreen';
import { ShopScreen } from './screens/ShopScreen';
import { StoreScreen } from './screens/StoreScreen';
import { TripsScreen } from './screens/TripsScreen';
import { saveFailed, update, useStore } from './store/local';
import { useStorePhotos } from './store/photos';
import type { Remote } from './store/remote';
import type { Lang } from './types';

const TABS = [['list', 'tabList'], ['prices', 'tabPrices'], ['map', 'tabMap'], ['receipts', 'tabReceipts']] as const;
const OTHER_PAGES: Record<string, Key> = { account: 'account', trips: 'tripsTitle', shop: 'shopTitle', privacy: 'privacyTitle', owner: 'ownerTitle', store: 'storeTitle' };
const NEEDS_CATALOG = ['list', 'trips', 'shop', 'prices', 'map', 'receipts', 'store'];
const LANGS: [Lang, Key][] = [['en', 'langEn'], ['fil', 'langFil'], ['ceb', 'langCeb']];

const onHash = (l: () => void) => {
  window.addEventListener('hashchange', l);
  return () => window.removeEventListener('hashchange', l);
};

export function App({ remote }: { remote: Remote }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const hasCatalog = useStore(s => s.catalog !== null);
  const isNew = useStore(s => s.lists.every(l => !l.lines.length)); // no receipts either
  const isEmpty = useStore(isListEmpty);
  const unsaved = useStore(saveFailed);
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1));
  const [name, about, kind] = hash.split('/'); // "prices/<item>/<kind>", "shop/<line>", "receipts/<receipt>"
  const page = Object.hasOwn(OTHER_PAGES, name) ? name : TABS.find(([id]) => id === name)?.[0] ?? 'list';
  const isIntro = page === 'list' && isEmpty; // says what the app is for, instead of the page's name
  const title = isIntro ? (isNew ? 'pitch' : 'promise') : OTHER_PAGES[page] ?? TABS.find(([id]) => id === page)![1];
  const heading = useRef<HTMLHeadingElement>(null);
  useStorePhotos(remote, useStore(s => openList(s).lines.map(l => l.placeId).join()));

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // A new page starts at its top, for eyes and for screen readers, or at the price it was opened for.
  useEffect(() => { if (location.hash) (document.getElementsByName(`paid-${about}`)[0] ?? heading.current)?.focus(); }, [page]);

  return (
    <>
      <header>
        {isIntro && <strong>{t('appName')}</strong>}
        {/* A new heading for each page: focusing one that already has the focus would not scroll to it. */}
        <h1 key={page} ref={heading} tabIndex={-1}>{t(title)}</h1>
        <select aria-label={t('language')} value={lang} onChange={e => update(s => ({ ...s, lang: e.target.value as Lang }))}>
          {LANGS.map(([id, key]) => <option key={id} value={id} lang={id}>{t(key)}</option>)}
        </select>
        <a className="button" href="#account" aria-label={t('account')} aria-current={page === 'account' ? 'page' : undefined}><Icon name="account" /></a>
      </header>
      {unsaved && <p role="alert" className="banner">{t('saveFailed')}</p>}
      <main>
        {/* One for each page, so the tabs lead away from a broken one. */}
        <CrashGuard key={`guard-${page}`}>
          {page === 'list' && isNew && <p className="hero">{t('pitchMore')}</p>}
          {NEEDS_CATALOG.includes(page) && !hasCatalog && <FirstLoad remote={remote} />}
          {page === 'list' && hasCatalog && <ListScreen />}
          {page === 'list' && <InstallHint />}
          {page === 'trips' && hasCatalog && <TripsScreen remote={remote} />}
          {page === 'shop' && hasCatalog && <ShopScreen lineId={about} />}
          {page === 'prices' && hasCatalog && <PricesScreen remote={remote} itemId={about} kindId={kind} />}
          {page === 'map' && hasCatalog && <MapScreen remote={remote} />}
          {page === 'receipts' && hasCatalog && <ReceiptsScreen justSaved={about} />}
          {page === 'store' && hasCatalog && <StoreScreen remote={remote} />}
          {page === 'account' && <AccountScreen remote={remote} />}
          {page === 'privacy' && <PrivacyScreen />}
          {page === 'owner' && <OwnerScreen remote={remote} />}
        </CrashGuard>
      </main>
      <nav>
        {TABS.map(([id, key]) => (
          <a key={id} className="button" href={`#${id}`} aria-current={page === id ? 'page' : undefined}><Icon name={id} />{t(key)}</a>
        ))}
      </nav>
    </>
  );
}
