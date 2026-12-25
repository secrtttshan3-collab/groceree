import { hasUnsavedReceipt } from '../core/receipts';
import { useT } from '../i18n';
import { thisBrowser, useInstall } from '../install';
import { useStore } from '../store/local';

export function InstallHint() {
  const t = useT();
  const install = useInstall();
  const signedIn = useStore(s => s.accountId !== null);
  const unsaved = useStore(hasUnsavedReceipt);
  const kind = thisBrowser();
  if (kind === 'installed' || (kind === 'other' && !install)) return null;

  return (
    <section className="card" aria-labelledby="install-title">
      <h2 id="install-title">{t(kind === 'inApp' ? 'inAppTitle' : 'installTitle')}</h2>
      {unsaved && <p className="banner">{t(signedIn ? 'notSavedYet' : 'onlyOnPhone')} <a className="button" href="#account">{t('account')}</a></p>}
      {kind === 'inApp' && <p>{t('inAppSteps')}</p>}
      {kind === 'ios' && <ol><li>{t('iosShare')}</li><li>{t('iosAdd')}</li></ol>}
      {kind === 'other' && install && <button type="button" onClick={install}>{t('install')}</button>}
    </section>
  );
}
