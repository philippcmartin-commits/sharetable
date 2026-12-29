import { t } from '@toastable/shared';
import type { SyncedTable } from '@toastable/shared';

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
