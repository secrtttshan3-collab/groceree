import { useT } from '../i18n';
import { useStore } from '../store/local';

/** With no signal, this is how old the prices on this phone are. */
export function PricesLoaded() {
  const t = useT();
  const lang = useStore(s => s.lang);
  const at = useStore(s => s.catalogAt);
  return at && <p className="small">{t('pricesLoaded', { when: new Date(at).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) })}</p>;
}
