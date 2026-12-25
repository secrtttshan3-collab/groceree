import { useStore } from '../store/local';
import type { Lang } from '../types';
import { ceb } from './ceb';
import { en, type Key } from './en';
import { fil } from './fil';

export { detectLang } from './detect';
export type { Key };

const words = { en, fil, ceb };

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  return words[lang][key].replace(/\{(\w+)\}/g, (blank, name) => String(vars[name] ?? blank));
}

export function useT() {
  const lang = useStore(s => s.lang);
  return (key: Key, vars?: Record<string, string | number>) => t(lang, key, vars);
}
