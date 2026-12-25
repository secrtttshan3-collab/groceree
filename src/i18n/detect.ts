import type { Lang } from '../types';

// Separate from index.ts so the store can use it without an import cycle.
export function detectLang(preferred: readonly string[]): Lang {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'en' || base === 'fil' || base === 'ceb') return base;
    if (base === 'tl') return 'fil';
  }
  return 'en';
}
