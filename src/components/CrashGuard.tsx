import { Component, type ReactNode } from 'react';
import { CONTACT } from '../config';
import { useT } from '../i18n';

/** Shows a way on when a page breaks, not a blank screen. Nothing is reported by itself: the shopper sees the email and sends it. */
export class CrashGuard extends Component<{ children: ReactNode }, { broken: boolean; error: unknown }> {
  state = { broken: false, error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { broken: true, error }; }
  render() { return this.state.broken ? <Crashed error={this.state.error} /> : this.props.children; }
}

function Crashed({ error }: { error: unknown }) {
  const t = useT();
  const page = location.hash.slice(1).split('/')[0] || 'list'; // not the rest, which can name a receipt
  const where = error instanceof Error ? (error.stack ?? '').slice(0, 1000) : '';
  const body = [String(error), `Page: ${page}`, navigator.userAgent, where].join('\n\n');
  return (
    <div role="alert" className="banner">
      <p>{t('crashed')}</p>
      <p className="actions">
        <button type="button" onClick={() => location.reload()}>{t('reload')}</button>
        <a className="button" href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Groceree: ${page}`)}&body=${encodeURIComponent(body)}`}>{t('crashReport')}</a>
      </p>
    </div>
  );
}
