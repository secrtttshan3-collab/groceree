import { CONTACT } from '../config';
import { useT, type Key } from '../i18n';

const PARTS: [Key, Key[]][] = [
  ['privacyPhoneTitle', ['privacyPhone', 'privacyPhotos', 'privacyLocation']],
  ['privacyKeptTitle', ['privacyKept', 'privacyKeptNames', 'privacyStore', 'privacyStorePhoto', 'privacyPoints', 'privacyWhy']],
  ['privacySeenTitle', ['privacySeenAll', 'privacySeenNever', 'privacySeenOwner', 'privacySeenHelpers']],
  ['privacyDeleteTitle', ['privacyDelete', 'privacyDeleteStays', 'privacyDeleteHow']],
];

export function PrivacyScreen() {
  const t = useT();
  return (
    <>
      {PARTS.map(([title, texts]) => (
        <section key={title}>
          <h2>{t(title)}</h2>
          {texts.map(k => <p key={k}>{t(k)}</p>)}
        </section>
      ))}
      <h2>{t('privacyContactTitle')}</h2>
      <p>{t('privacyContact')}</p>
      <p><a className="button" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      <p><a className="button" href="#account">{t('account')}</a></p>
    </>
  );
}
