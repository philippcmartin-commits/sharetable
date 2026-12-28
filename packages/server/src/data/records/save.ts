import { COMPUTED_TYPES } from '@sharetable/shared';
import type { Field, StoredCell } from '@sharetable/shared';
import type { RecordChange, Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';

/** Column of `records` that keeps the cells of a field. null: it is kept elsewhere, in `links` or in a column of its own. */
function columnOf(field: Field): 'cells' | 'computed' | null {
  if (COMPUTED_TYPES.has(field.type)) return 'computed';
  switch (field.type) {
    case 'modifiedTime': case 'modifiedBy': return field.options.watchedFieldIds ? 'computed' : null;
    case 'link': case 'autonumber': case 'button': case 'createdTime': case 'createdBy': return null;
    default: return 'cells';
  }
}

/** Writes the records. Only changed cells are sent, so cells of fields in the trash stay in the database. */
export function saveRecords(stage: Stage, changes: readonly RecordChange[]): void {
  for (const { id, kind, after, fieldIds } of changes) {
    const patches: Record<'cells' | 'computed', Record<string, StoredCell>> = { cells: {}, computed: {} };
    for (const fieldId of fieldIds) {
      const field = stage.schema.fields.get(fieldId);
      const column = field && columnOf(field);
      if (column) patches[column][fieldId] = after.cells[fieldId] ?? null;
    }
    // What stays the same isn't written: a new name can change the results of 50,000 records and no cell. json_patch replaces the named keys and removes those that are null.
    const columns = (['cells', 'computed'] as const).filter((column) => Object.keys(patches[column]).length > 0);
    prepared(stage.db, `UPDATE records SET ${columns.map((column) => `${column} = json_patch(${column}, ?), `).join('')}revision = ?, modified_at = ?, modified_by = ?, edited_at = ?, deleted_at = ? WHERE id = ?`)
      .run(...columns.map((column) => JSON.stringify(patches[column])), after.revision, after.modifiedAt, after.modifiedBy, after.editedAt ? JSON.stringify(after.editedAt) : null, kind === 'deleted' ? stage.now : null, id);
  }
}
