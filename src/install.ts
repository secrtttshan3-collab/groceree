import { useSyncExternalStore } from 'react';

export function browserKind(userAgent: string, standalone: boolean): 'installed' | 'inApp' | 'ios' | 'other' {
  if (standalone) return 'installed';
  if (/FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|trill_|TikTok/i.test(userAgent)) return 'inApp';
  return /iPhone|iPad|iPod/.test(userAgent) ? 'ios' : 'other';
}

export function thisBrowser() {
  const ua = navigator.userAgent;
  // iPads ask for desktop pages and call themselves Macintosh; only the touch screen gives them away.
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true;
  return browserKind(iPad ? `${ua} iPad` : ua, standalone);
}

// Android's install event can fire before the first screen is drawn, so it is caught here.
let offer: (Event & { prompt(): unknown }) | null = null;
const listeners = new Set<() => void>();
const set = (e: typeof offer) => { offer = e; listeners.forEach(l => l()); };

globalThis.window?.addEventListener('beforeinstallprompt', e => { e.preventDefault(); set(e as NonNullable<typeof offer>); });
globalThis.window?.addEventListener('appinstalled', () => set(null));

/** The install function while the browser offers one, otherwise null. */
export function useInstall(): (() => void) | null {
  const e = useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => offer);
  // A prompt can only be used once.
  return e && (() => { e.prompt(); set(null); });
}
