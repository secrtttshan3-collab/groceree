import { useEffect, useReducer, useState, type FormEvent } from 'react';
import { RANKS } from '../config';
import { useT, type Key } from '../i18n';
import { getState, useStore } from '../store/local';
import { clearOwnPhotos, ownPhotoCount, useOwnPhotoCount } from '../store/photos';
import { Offline, type Points, type Remote } from '../store/remote';
import { answerShare, clearPhone, hasUnsent, replaceAccount, signIn, signOut, sync } from '../store/sync';
import { useAction } from '../useAction';

const RESEND_MS = 60_000; // Supabase refuses a second code sooner

/** `n` is null when the photos could not be read. */
const photosText = (t: ReturnType<typeof useT>, n: number | null, key: Key = 'losePhotos') => n === null ? t('photosUnknown') : t(key, { n });

export function AccountScreen({ remote }: { remote: Remote }) {
  const t = useT();
  const accountId = useStore(s => s.accountId);
  const [session, setSession] = useState<{ of: string | null; user: string | null; owner: boolean } | null>(null);
  const [checks, checkAgain] = useReducer((n: number) => n + 1, 0);
  const [deleted, setDeleted] = useState<'all' | 'notPhotos' | null>(null);

  // The session can end, or belong to someone else, while the phone still holds this person's lists.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const user = await remote.userId();
        if (live) setSession({ of: accountId, user, owner: false });
        if (user && user === accountId && await remote.isOwner() && live) setSession({ of: accountId, user, owner: true });
      } catch { /* no signal: the owner link waits for the next visit */ }
    })();
    return () => { live = false; };
  }, [remote, accountId, checks]);

  const known = session?.of === accountId ? session : null;
  if (accountId && known?.user && known.user !== accountId) return <OtherPerson remote={remote} onDone={checkAgain} />;
  const over = accountId !== null && known?.user === null;
  return (
    <>
      {deleted === 'all' && !accountId && <p role="status" className="banner">{t('deleted')}</p>}
      {deleted === 'notPhotos' && !accountId && <PhotosLeft onDeleted={() => setDeleted('all')} />}
      {over && <p className="banner">{t('sessionOver')}</p>}
      {!accountId || over
        ? <SignIn remote={remote} onDone={() => { setDeleted(null); checkAgain(); }} />
        : <>
          <p role="status">{t('signedIn')}</p>
          <ShareQuestion />
          {known?.user && <MyPoints remote={remote} />}
          <SignOut remote={remote} onUnsent={checkAgain} />
          <DeleteAccount remote={remote} onDeleted={setDeleted} />
        </>}
      <ul className="plain rows">
        {accountId && !over && known?.owner && <li><a className="button row" href="#owner">{t('ownerTitle')}</a></li>}
        <li><a className="button row" href="#store">{t('storeLink')}</a></li>
        <li><a className="button row" href="#privacy">{t('privacyLink')}</a></li>
      </ul>
    </>
  );
}

function SignIn({ remote, onDone }: { remote: Remote; onDone: () => void }) {
  const t = useT();
  const { busy, error, setError, run } = useAction();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    // Read from the clock, because timers stop while the shopper is in the email app.
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resendAt]);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const send = () => run(async () => {
    await remote.requestCode(email.trim());
    setSent(true);
    setNow(Date.now());
    setResendAt(Date.now() + RESEND_MS);
  }, 'codeNotSent');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!sent) return void send();
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) return setError('codeWrong');
    void run(async () => {
      await signIn(remote, email.trim(), digits);
      onDone();
    }, 'codeWrong');
  };

  return (
    <form onSubmit={submit}>
      {sent ? <>
        <p role="status">{t('codeSent', { email: email.trim() })}</p>
        <label>{t('code')}
          <input key="code" value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus required />
        </label>
      </> : <>
        <p>{t('signInWhy')}</p>
        <label>{t('email')}
          <input key="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
        </label>
      </>}
      {error && <p role="alert" className="banner">{t(error)}</p>}
      <p className="actions">
        <button type="submit" className="primary" disabled={busy}>{t(sent ? 'signIn' : 'sendCode')}</button>
        {sent && <>
          <button type="button" disabled={busy || wait > 0} onClick={send}>{wait ? t('resendWait', { n: wait }) : t('resend')}</button>
          <button type="button" disabled={busy} onClick={() => { setSent(false); setCode(''); setError(null); }}>{t('otherEmail')}</button>
        </>}
      </p>
    </form>
  );
}

function OtherPerson({ remote, onDone }: { remote: Remote; onDone: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const photos = useOwnPhotoCount();
  const onlyPhotos = !useStore(hasUnsent) && photos !== 0;
  return (
    <section>
      <h2>{t(!onlyPhotos ? 'otherUnsentTitle' : photos === null ? 'otherUsedTitle' : 'otherPhotosTitle')}</h2>
      <div role="alert">
        {!onlyPhotos && <p>{t('otherUnsentText')}</p>}
        {photos !== 0 && <p>{photosText(t, photos, 'otherPhotosText')}</p>}
      </div>
      {error && <p role="alert" className="banner">{t(error)}</p>}
      <p className="actions">
        {/* Not sync's signOut, which would clear the phone. */}
        <button type="button" disabled={busy} onClick={() => run(async () => { await remote.signOut(); onDone(); })}>{t('otherUnsentBack')}</button>
        <button type="button" disabled={busy} onClick={() => run(async () => { await replaceAccount(remote); onDone(); })}>{t('otherUnsentGo')}</button>
      </p>
    </section>
  );
}

function ShareQuestion() {
  const t = useT();
  // Some may have been deleted since.
  const n = useStore(s => s.askToShare ? s.lists.filter(l => s.olderReceiptIds?.includes(l.id)).length : 0);
  const [isShared, setIsShared] = useState(false);
  if (!n) return isShared && <p role="status" className="thanks">{t('sharedEarlier')}</p>;
  return (
    <section>
      <h2>{t('shareTitle')}</h2>
      <p>{t('shareText', { n })}</p>
      <p className="actions">
        <button type="button" className="primary" onClick={() => { answerShare(true); setIsShared(true); }}>{t('shareYes')}</button>
        <button type="button" onClick={() => answerShare(false)}>{t('shareNo')}</button>
      </p>
    </section>
  );
}

function MyPoints({ remote }: { remote: Remote }) {
  const t = useT();
  const { error, run } = useAction();
  const syncedAt = useStore(s => s.catalogAt); // a receipt just sent can change them
  const [points, setPoints] = useState<Points | null>(null);
  useEffect(() => {
    let live = true;
    void run(async () => {
      const p = await remote.myPoints();
      if (live) setPoints(p);
    });
    return () => { live = false; };
  }, [remote, syncedAt]);

  if (!points) return <section><h2>{t('pointsTitle')}</h2><p role="status">{t(error ?? 'loading')}</p></section>;
  const { total, month, place, of } = points;
  const at = RANKS.findIndex(([needed]) => total >= needed);
  const next = RANKS[at - 1];
  return (
    <section>
      <h2>{t('pointsTitle')}</h2>
      <p><strong>{t(RANKS[at][1])}</strong></p>
      <p>{t('pointsTotal', { n: total })}</p>
      {next && <p>{t('pointsNext', { rank: t(next[1]), n: next[0] - total })}</p>}
      <p>{month ? t('pointsMonth', { n: month, place, of }) : t('pointsNone')}</p>
      <p className="small">{t('pointsHow')}</p>
    </section>
  );
}

function SignOut({ remote, onUnsent }: { remote: Remote; onUnsent: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const photos = useOwnPhotoCount();
  const [warn, setWarn] = useState<'photos' | 'unsent' | null>(null);
  const leave = async () => {
    if (await signOut(remote) === 'done') return;
    setWarn('unsent');
    onUnsent(); // the session may be over already, and then signing in again is what saves them
  };
  const start = async () => {
    if (await ownPhotoCount() !== 0) setWarn('photos');
    else await leave();
  };
  const leaveAnyway = async () => {
    await clearOwnPhotos();
    await remote.signOut();
    clearPhone();
  };
  return (
    <section>
      <h2>{t('signOut')}</h2>
      <p>{t('signOutText')}</p>
      {warn && <p role="alert" className="banner">{warn === 'photos' ? photosText(t, photos) : t('signOutUnsent')}</p>}
      {error && <p role="alert" className="banner">{t(error)}</p>}
      <p className="actions">
        {warn ? <>
          <button type="button" disabled={busy} onClick={() => setWarn(null)}>{t('cancel')}</button>
          {warn === 'photos'
            ? <button type="button" disabled={busy} onClick={() => run(leave)}>{t('signOutLosePhotos')}</button>
            : <button type="button" disabled={busy} onClick={() => run(leaveAnyway)}>{t('signOutAnyway')}</button>}
        </> : <button type="button" disabled={busy} onClick={() => run(start)}>{t('signOut')}</button>}
      </p>
    </section>
  );
}

function DeleteAccount({ remote, onDeleted }: { remote: Remote; onDeleted: (what: 'all' | 'notPhotos') => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const photos = useOwnPhotoCount();
  const [asked, setAsked] = useState(false);
  const remove = () => run(async () => {
    // A receipt just made private or deleted must reach the server first, or its prices would stay shared for good.
    if (await sync(remote) === 'offline') throw new Offline();
    const { deletedListIds, lists } = getState();
    if (deletedListIds.length || lists.some(l => l.finished && !l.shared && l.dirty)) throw new Error('the server may still share a private or deleted receipt');
    await remote.deleteAccount();
    clearPhone();
    // Last, because a refused deletion must keep everything.
    const cleared = await clearOwnPhotos().catch((e: unknown) => { console.error('the photos could not be deleted', e); return false; });
    onDeleted(cleared ? 'all' : 'notPhotos');
  }, 'deleteFailed');
  return (
    <section>
      <h2>{t('deleteTitle')}</h2>
      {asked && (
        <div role="alert">
          <p>{t('deleteText')}</p>
          {photos !== 0 && <p>{photosText(t, photos)}</p>}
        </div>
      )}
      {error && <p role="alert" className="banner">{t(error)}</p>}
      <p className="actions">
        {asked ? <>
          <button type="button" disabled={busy} onClick={() => setAsked(false)}>{t('cancel')}</button>
          <button type="button" disabled={busy} onClick={remove}>{t('deleteYes')}</button>
        </> : <button type="button" onClick={() => setAsked(true)}>{t('deleteAccount')}</button>}
      </p>
    </section>
  );
}

/** The account is gone, but the photos on the phone may not be. */
function PhotosLeft({ onDeleted }: { onDeleted: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const remove = () => run(async () => {
    if (!await clearOwnPhotos()) throw new Error('photos may be left on this phone');
    onDeleted();
  });
  return (
    <>
      <p role="alert" className="banner">{t('photosLeft')}</p>
      {error && <p role="alert" className="banner">{t(error)}</p>}
      <p><button type="button" disabled={busy} onClick={remove}>{t('deletePhotos')}</button></p>
    </>
  );
}
