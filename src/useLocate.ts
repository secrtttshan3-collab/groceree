import { useState } from 'react';
import type { LatLng } from './types';

/** Asks the phone where it is. Callers keep the answer in React state only: see the privacy rules. */
export function useLocate(onFound: (at: LatLng) => void, options?: PositionOptions) {
  const [locating, setLocating] = useState<'busy' | 'failed' | null>(null);
  const locate = () => {
    if (!navigator.geolocation) { setLocating('failed'); return; }
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { onFound({ lat: coords.latitude, lng: coords.longitude }); setLocating(null); },
      () => setLocating('failed'),
      { timeout: 20_000, ...options },
    );
  };
  return { locating, locate };
}
