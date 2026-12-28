import type { Id } from '@sharetable/shared';
import { planOf } from '../calculation/plan.ts';
import type { Stage } from '../memory/stage.ts';

/**
 * "Last modified" of the record and of fields that watch certain others. Only what a person or automation changed counts,
 * never a recalculation. Runs before the recalculation, because formulas can read these fields.
 */
export function markModified(stage: Stage, by: Id<'user'> | null): void {
  const { timed } = planOf(stage.schema);
  for (const { id, tableId, kind } of stage.changes()) {
    const edited = stage.editedFields(id);
    if (edited.size === 0 || kind === 'deleted') continue;
    if (!stage.isNew(id)) stage.setModified(tableId, id, by);
    for (const fieldId of edited) if (timed.has(fieldId)) stage.setEditedAt(tableId, id, fieldId, stage.now);
    for (const field of stage.schema.tables.get(tableId)?.fields ?? []) {
      if ((field.type !== 'modifiedTime' && field.type !== 'modifiedBy') || !field.options.watchedFieldIds?.some((watched) => edited.has(watched))) continue;
      stage.setCell(tableId, id, field.id, field.type === 'modifiedTime' ? stage.now : by, false);
    }
  }
}
