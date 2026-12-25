import { useEffect, useReducer, useState } from 'react';
import { pictureUrl } from '../core/photos';
import { useT } from '../i18n';
import { Offline, type Remote } from '../store/remote';

interface Props {
  remote: Remote; id: string; alt: string;
  onShown?: () => void; // once it can really be seen
  onReload: () => void; // to look whether it is still there at all
}

/** A photo straight from the server, never kept on the phone because it may not be public. Give it its id as `key`. */
export function RemotePhoto({ remote, id, alt, onShown, onReload }: Props) {
  const t = useT();
  const [jpeg, setJpeg] = useState<string | null>(); // undefined until loaded, null when that failed or it is gone
  const [tries, tryAgain] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let live = true;
    void (async () => {
      let found: string | null = null;
      try {
        found = await remote.storePhoto(id);
      } catch (e) {
        if (!(e instanceof Offline)) console.error(e);
      }
      if (live) setJpeg(found);
    })();
    return () => { live = false; };
  }, [remote, id, tries]);

  if (jpeg) return <img className="picture" src={pictureUrl(jpeg)} alt={alt} onLoad={onShown} onError={() => setJpeg(null)} />;
  if (jpeg === undefined) return <p role="status">{t('loading')}</p>;
  return (
    <>
      <p role="alert">{t('tryAgain')}</p>
      <button type="button" onClick={() => { setJpeg(undefined); tryAgain(); onReload(); }}>{t('reload')}</button>
    </>
  );
}
