import type { Id, TableDescription } from '@sharetable/shared';
import { movedFields, orderedFields } from '../../grid/columns.ts';
import type { GridConfig } from '../../grid/columns.ts';

export interface Beside { fieldId: Id<'field'>; side: 'left' | 'right' }
/** The fields of a view with a new one where it was asked for. `table` already has the new field. */
export function placedFields(table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, shown: GridConfig['fields'], newId: Id<'field'>, { fieldId, side }: Beside): GridConfig['fields'] {
  const order = orderedFields(table, shown).map(({ field }) => field.id).filter((id) => id !== newId);
  const at = order.indexOf(fieldId);
  return movedFields(table, shown, newId, at < 0 ? null : order[at + (side === 'right' ? 1 : 0)] ?? null);
}
