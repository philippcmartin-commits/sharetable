import { createStore, useStore } from './store.ts';

type Theme = 'system' | 'light' | 'dark';
const KEY = 'theme';
const read = (): Theme => { try { const kept = localStorage.getItem(KEY); return kept === 'light' || kept === 'dark' ? kept : 'system'; } catch { return 'system'; } };
const theme = createStore<Theme>(typeof document === 'undefined' ? 'system' : read());

export const useTheme = (): Theme => useStore(theme);
export function setTheme(next: Theme): void {
  if (next === 'system') delete document.documentElement.dataset['theme']; else document.documentElement.dataset['theme'] = next;
  try { if (next === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch { /* Only for this visit, then. */ }
  theme.set(next);
}
if (typeof document !== 'undefined') setTheme(theme.get());
