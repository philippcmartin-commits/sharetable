import { t } from '@sharetable/shared';
import type { SyncedTable, TableDescription } from '@sharetable/shared';
import type { IconName } from '../parts/drawings.ts';

/** `icon` and `words` always stand together: nobody has to know the picture. */
export interface Sign { icon: IconName; words: string }
type Table = Pick<TableDescription, 'sync'>;

const FROM_ELSEWHERE = t('Comes from another base');
/** Beside the name of a table. null: it is an ordinary one. */
export function tableSign({ sync }: Table): Sign | null {
  if (!sync) return null;
  return sync.state === 'paused' ? { icon: 'fromElsewhere', words: t('Comes from another base, paused') } : { icon: 'fromElsewhere', words: FROM_ELSEWHERE };
}
const synced = ({ sync }: Table, fieldId: string): SyncedTable['fields'][number] | undefined => sync?.fields.find((field) => field.fieldId === fieldId);
/** Beside the name of a field. null: it belongs to this table only. */
export function fieldSign(table: Table, fieldId: string): Sign | null {
  const field = synced(table, fieldId);
  if (!field && table.sync?.names.some((one) => one.fieldId === fieldId)) return { icon: 'link', words: t('Follows names from another base. You can add links and take them away here, and nothing of it goes back.') };
  if (!field) return null;
  return field.goesBack ? { icon: 'repeat', words: t('Comes from another base. What you change here changes there too.') } : { icon: 'fromElsewhere', words: ONLY_THERE };
}
const ONLY_THERE = t('Comes from another base. It can only be changed there.');

/** Why nobody can write into this field here, or undefined if the sync isn't the reason. */
export const whyFixed = (table: Table, fieldId: string): string | undefined => (synced(table, fieldId)?.goesBack === false ? ONLY_THERE : undefined);
export const whyNoNew = ({ sync }: Table): string | undefined => (sync && !sync.mayCreate ? t('New records are made in the other base') : undefined);
export const whyNoDelete = ({ sync }: Table): string | undefined => (sync && !sync.mayDelete ? t('Records are deleted in the other base') : undefined);
/** The field itself belongs to the source: its type, its options and that it is there. */
export const whyKept = (table: Table, fieldId: string): string | undefined => (synced(table, fieldId) ? t('It comes from another base. Take it out of the sync first') : undefined);
/** Options that somebody adds here reach the source. */
export const takesOptions = (table: Table, fieldId: string): boolean => table.sync?.mayAddOptions === true && synced(table, fieldId)?.goesBack === true;

/** What people can do in a copy, for the button above its views. */
export function whatIsOpen({ fields, mayCreate, mayDelete }: Pick<SyncedTable, 'fields' | 'mayCreate' | 'mayDelete'>): string[] {
  const back = fields.filter(({ goesBack }) => goesBack).length;
  return [
    back === 0 ? t('The fields from there can only be changed there.') : back === fields.length ? t('What you change in the fields from there changes there too.')
      : t('What you change in some of the fields from there changes there too. The others can only be changed there. The sign beside the name of a field says which it is.'),
    mayCreate ? t('New records are made in the other base too.') : t('New records are made in the other base and then appear here.'),
    mayDelete ? t('Records that you delete here are deleted in the other base too.') : t('Records are deleted in the other base and then go here too.'),
    t('Fields that were added here belong to this base only.'),
  ];
}
