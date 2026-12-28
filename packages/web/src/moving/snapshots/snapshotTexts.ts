import { locale, t, tCount } from '@sharetable/shared';
import type { SnapshotSummary } from '@sharetable/shared';
import { sizeText } from '../../files/fileKinds.ts';

/** Who took it, or why it was taken by itself. */
export function byText({ reason, takenBy }: Pick<SnapshotSummary, 'reason' | 'takenBy'>): string {
  if (reason === 'daily') return t('Taken by itself, once a day');
  if (reason === 'purge') return t('Taken by itself, before a table was deleted for good');
  return takenBy ? t('By {name}|person', { name: takenBy.name }) : t('By somebody whose account is gone');
}
export const contentText = ({ size, tables, records, files }: Pick<SnapshotSummary, 'size' | 'tables' | 'records' | 'files'>): string =>
  [tCount(tables, '{count} table', '{count} tables'), tCount(records, '{count} record', '{count} records'), ...(files > 0 ? [tCount(files, '{count} file', '{count} files')] : []), sizeText(size)].join(' · ');

/** One that was taken by itself is only called by its day, which everybody reads in their own way. */
export const nameOf = ({ name, reason }: Pick<SnapshotSummary, 'name' | 'reason'>): string =>
  (reason !== 'person' && /^\d{4}-\d\d-\d\d$/.test(name) ? new Date(name).toLocaleDateString(locale(), { dateStyle: 'long', timeZone: 'UTC' }) : name);
/** A name for one that is taken now. */
export const suggestedName = (now: Date): string => now.toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
/** As the server would call it: with the day on which it was taken, by the clock of the base. */
export function nameForCopy(baseName: string, takenAt: string, timeZone: string): string {
  const day = new Date(takenAt).toLocaleDateString('sv-SE', { timeZone });
  return `${[...baseName].slice(0, 100).join('')} (${day})`;
}
