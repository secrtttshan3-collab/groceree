import { useEffect, useId, useRef, useState } from 'react';
import { today } from '../core/dates';
import { placeLabel, resolve } from '../core/names';
import { photoFor, pictureUrl, placeKey } from '../core/photos';
import { useT } from '../i18n';
import { dateText } from '../i18n/units';
import { useCatalog, useStore } from '../store/local';
import { removeOwnPhoto, saveOwnPhoto, usePhotos } from '../store/photos';
import type { Photo } from '../types';
import { useAction } from '../useAction';
import { PhotoInputs } from './PhotoInputs';

/** The photo of a place, or with `offer` the buttons to take one, or nothing. */
export function StallPhoto({ placeId, offer = false }: { placeId: string; offer?: boolean }) {
  const t = useT();
  const c = useCatalog();
  const photos = usePhotos();
  const state = useStore(s => s);
  const photo = photoFor(state, photos, placeId);
  const root = useRef<HTMLDivElement>(null);
  // Another place starts afresh, without a message about the last one. The same place with a new id does not.
  const [at, setAt] = useState(placeId);
  if (placeKey(state, at) !== placeKey(state, placeId)) setAt(placeId);
  const place = c.places.find(p => p.id === resolve(placeId, c.places));
  if (!place || !(photo || offer)) return null;

  // What was tapped is gone after a change, so the focus goes to what took its place, unless it is on something else by now.
  const change = async (job: Promise<void>) => {
    const around = root.current?.closest('fieldset') ?? root.current?.parentElement; // none once the page was left
    await job;
    if (document.activeElement !== document.body) return;
    const next = root.current?.querySelector<HTMLElement>('button, input');
    if (next) return next.focus();
    if (!around) return;
    around.tabIndex = -1; // nothing took its place
    around.focus();
  };
  const save = (jpeg: string) => change(saveOwnPhoto(placeId, jpeg));
  return (
    <div key={at} ref={root} className="photo">
      {photo ? <Thumb photo={photo} name={placeLabel(c.places, placeId)} onTake={save} onRemove={() => change(removeOwnPhoto(placeId))} /> : (
        <>
          <PhotoInputs take={place.type === 'shop' ? 'takeShopPhoto' : 'takeStallPhoto'} failed="photoNotSaved" onPick={save} />
          <span className="small">{t('photoOnlyYou')}</span>
        </>
      )}
    </div>
  );
}

interface ThumbProps { photo: Photo; name: string; onTake: (jpeg: string) => Promise<void>; onRemove: () => Promise<void> }

function Thumb({ photo, name, onTake, onRemove }: ThumbProps) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const { error, run } = useAction();
  const whose = t(photo.mine ? 'photoYours' : 'photoFromStore');
  return (
    <>
      <button type="button" className="thumb" aria-label={`${t('photoOf', { place: name })}. ${whose}`} onClick={() => setIsOpen(true)}>
        <img src={pictureUrl(photo.jpeg)} alt="" />
      </button>
      <span aria-hidden="true">{whose}</span>
      {error && <p role="alert">{t(error)}</p>}
      {isOpen && <LargePhoto photo={photo} name={name} onTake={onTake} onRemove={() => void run(onRemove)} onClosed={() => setIsOpen(false)} />}
    </>
  );
}

function LargePhoto({ photo, name, onTake, onRemove, onClosed }: Omit<ThumbProps, 'onRemove'> & { onRemove: () => void; onClosed: () => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal(); }, []);
  const close = () => dialog.current?.close(); // the browser then gives the focus back to the small photo
  const date = dateText(today(new Date(photo.at)), lang);
  return (
    <dialog ref={dialog} aria-labelledby={id} onClose={onClosed}>
      <h2 id={id}>{name}</h2>
      <img src={pictureUrl(photo.jpeg)} alt={t('photoOf', { place: name })} />
      <p>{t(photo.mine ? 'photoYoursOn' : 'photoFromStoreOn', { date })}</p>
      <div className="actions">
        <button type="button" onClick={close}>{t('close')}</button>
        <PhotoInputs take={photo.mine ? 'takeNewPhoto' : 'takeMyOwn'} failed="photoNotSaved" onPick={async jpeg => { await onTake(jpeg); close(); }} />
        {photo.mine && <button type="button" className="quiet" onClick={() => { close(); onRemove(); }}>{t('removePhoto')}</button>}
      </div>
    </dialog>
  );
}
