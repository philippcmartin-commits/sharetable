import { t } from '@sharetable/shared';
import type { MenuItem } from '../../parts/Menu.tsx';
import type { Can } from './useDates.ts';

/** The keys that change dates as entries of a menu, for those who don't know them. */
export function dateItems(can: Can, onChange: (what: 'move' | 'end', days: number) => void): MenuItem[] {
  const entry = (label: string, hint: string, what: 'move' | 'end', days: number): MenuItem => ({ label, hint, onSelect: () => { onChange(what, days); } });
  return [
    ...(can.move ? [entry(t('A day later'), t('Shift+→'), 'move', 1), entry(t('A day earlier'), t('Shift+←'), 'move', -1)] : []),
    ...(can.move ? [entry(t('A week later'), t('Shift+↓'), 'move', 7), entry(t('A week earlier'), t('Shift+↑'), 'move', -7)] : []),
    ...(can.end ? [entry(t('End a day later'), t('Ctrl+Shift+→'), 'end', 1), entry(t('End a day earlier'), t('Ctrl+Shift+←'), 'end', -1)] : []),
  ];
}
