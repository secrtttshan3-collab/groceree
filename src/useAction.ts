import { useState } from 'react';
import type { Key } from './i18n';
import { Offline } from './store/remote';

/** Runs one job at a time and keeps the message to show when it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key | null>(null);
  async function run(job: () => Promise<void>, failed: Key = 'tryAgain') {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      if (!(e instanceof Offline)) console.error(e);
      setError(e instanceof Offline ? 'noSignal' : failed);
    }
    setBusy(false);
  }
  return { busy, error, setError, run };
}
