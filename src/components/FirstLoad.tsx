import { useState } from 'react';
import { useT } from '../i18n';
import type { Remote } from '../store/remote';
import { sync, type SyncResult } from '../store/sync';

/** Shown until the first list of items and prices has arrived. */
export function FirstLoad({ remote }: { remote: Remote }) {
  const t = useT();
  const [result, setResult] = useState<SyncResult | 'busy' | null>(null);
  const retry = async () => {
    setResult('busy');
    setResult(await sync(remote));
  };
  return (
    <>
      <p>{t('firstLoad')}</p>
      <button type="button" disabled={result === 'busy'} onClick={retry}>{t(result === 'busy' ? 'loading' : 'reload')}</button>
      {result === 'offline' && <p role="alert" className="banner">{t('noSignal')}</p>}
      {result === 'failed' && <p role="alert" className="banner">{t('loadFailed')}</p>}
    </>
  );
}
