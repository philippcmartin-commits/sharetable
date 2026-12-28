import { t, tCount } from '@sharetable/shared';
import type { SyncHow, SyncLack, SyncView } from '@sharetable/shared';

/** What a person has to be allowed. Each one is a line of a list. */
export const RIGHTS: Record<SyncLack, string> = {
  sourceAccess: t('Manage access to the table in the other base'), sourceExport: t('Export the table in the other base'), sourceRecords: t('See all records of the table in the other base'),
  sourceFields: t('See every chosen field, and every field of the conditions, completely'), sourceEdit: t('Change every field whose changes go back'),
  sourceCreate: t('Create records in the other base'), sourceDelete: t('Delete records in the other base'), sourceStructure: t('Change the fields of the table in the other base'),
  copyRecords: t('See all records of the table that names are linked to, and edit the link'),
  copyStructure: t('Add tables to the base of the copy'), copyAccess: t('Manage access to the base of the copy'),
};
const isInCopy = (lack: SyncLack): boolean => lack === 'copyStructure' || lack === 'copyAccess' || lack === 'copyRecords';
/** Who can give these rights. */
export function whoHelps(missing: readonly SyncLack[]): string {
  const inCopy = missing.some(isInCopy);
  if (inCopy && !missing.every(isInCopy)) return t('The people who manage access in the two bases can give you these rights, or do it themselves.');
  return inCopy ? t('Somebody who manages access in the base of the copy can give you these rights, or do it for you.') : t('Somebody who manages access in the other base can give you these rights, or do it for you.');
}
/** Each once, in a fixed order. */
export const eachOnce = (missing: readonly SyncLack[]): SyncLack[] => (Object.keys(RIGHTS) as SyncLack[]).filter((lack) => missing.includes(lack));

/** What a field becomes in the copy. */
export const HOW: Record<SyncHow, string> = {
  same: t('The same field'), link: t('A link, because the linked table is synced into the same base'), files: t('The same files'),
  names: t('The names of the linked records, as text'), value: t('The value only. It is still worked out in its own base'),
};
export function waysText({ fields, mayCreate, mayDelete }: { fields: readonly { goesBack: boolean }[]; mayCreate: boolean; mayDelete: boolean }): string {
  const isBoth = mayCreate || mayDelete || fields.some(({ goesBack }) => goesBack);
  if (!isBoth) return t('One way: changes go from the source to the copy.');
  if (mayCreate && mayDelete) return t('Both ways: changes in the copy go back, and so do new and deleted records.');
  if (mayCreate) return t('Both ways: changes in the copy go back, and so do new records.');
  return mayDelete ? t('Both ways: changes in the copy go back, and so do deleted records.') : t('Both ways: changes in the copy go back.');
}
export function progressText(progress: NonNullable<SyncView['progress']>): string {
  if ('share' in progress) return progress.share === 0 ? t('Just begun') : t('About {percent}% done', { percent: Math.round(progress.share * 100) });
  const { done, total } = progress;
  return total === 0 ? t('Getting ready') : tCount(total, '{done} of {count} records', '{done} of {count} records', { done: Math.min(done, total) });
}
