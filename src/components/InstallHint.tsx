import { useT } from '../i18n';
import { thisBrowser, useInstall } from '../install';
import { useStore } from '../store/local';

export function InstallHint() {
  const t = useT();
  const install = useInstall();
  const onlyHere = useStore(s => s.accountId === null && s.lists.some(l => l.finished));
  const kind = thisBrowser();
  if (kind === 'installed' || (kind === 'other' && !install)) return null;

  return (
    <section aria-labelledby="install-title">
      <h2 id="install-title">{t(kind === 'inApp' ? 'inAppTitle' : 'installTitle')}</h2>
      {onlyHere && <p className="banner">{t('onlyOnPhone')} <a className="button" href="#account">{t('account')}</a></p>}
      {kind === 'inApp' && <p>{t('inAppSteps')}</p>}
      {kind === 'ios' && <ol><li>{t('iosShare')}</li><li>{t('iosAdd')}</li></ol>}
      {kind === 'other' && install && <button type="button" onClick={install}>{t('install')}</button>}
    </section>
  );
}
