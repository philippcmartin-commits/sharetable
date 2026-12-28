import type { BaseDescription, ChangeSync, Id, SyncView } from '@sharetable/shared';
import { fieldIn } from '../../fields/look.ts';

/** All fields of the sync as they are, and whether this link goes back. Always said, so that nothing goes back that nobody was asked about. */
export const fieldsWith = (sync: Pick<SyncView, 'fields'>, linkId: Id<'field'>, goesBack: boolean): NonNullable<ChangeSync['fields']> =>
  sync.fields.flatMap((field) => (field.sourceFieldId ? [{ fieldId: field.sourceFieldId, goesBack: field.sourceFieldId === linkId ? goesBack : field.goesBack }] : []));

/** Other fields of this base that have only names of the same table, as `"field" (table)`. They become links in the same moment, because one person keeps all of these syncs. */
export function otherNames(syncs: readonly SyncView[], sync: SyncView, source: BaseDescription, tableId: Id<'table'>, except: Id<'field'>): string[] {
  const beside = syncs.filter((one) => one.direction === 'in' && one.isMine && one.state === 'on' && one.source?.baseId === source.id);
  return beside.flatMap((one) => one.fields.flatMap(({ sourceFieldId, how }) => {
    if (how !== 'names' || !sourceFieldId || (one.id === sync.id && sourceFieldId === except)) return [];
    const field = fieldIn(source, sourceFieldId);
    return field?.type === 'link' && field.options.tableId === tableId ? [`"${field.name}" (${one.copy?.tableName ?? ''})`] : [];
  }));
}
