import { AppError, phrase } from '@toastable/shared';
import type { FieldDefault, Id, PageButton, StoredCell } from '@toastable/shared';
import { validateCell } from '../cells/validate.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { writeAttached } from '../records/attached.ts';
import { needButton } from '../records/button.ts';
import { defaultCell, fitsWritten } from '../records/defaults.ts';
import { openRequest } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';
import { trashRecords } from '../records/trash.ts';
import { visibleRecord } from '../records/update.ts';

const noLonger = (): never => { throw new AppError('conflict', phrase('The settings of this button do not fit any more')); };

/**
 * Changes or deletes one record as the published settings of the button say. Nothing of it comes from whoever clicks. The gate is the one through this page,
 * and has worked out which of these fields the person may write by it (`doorActs`).
 */
export function act(store: RecordStore, gate: Gate, { tableId, recordId }: { tableId: Id<'table'>; recordId: Id<'record'> }, { id, set, removes }: PageButton): void {
  writeAttached(store, gate, tableId, (stage) => {
    const request = openRequest(stage, gate, tableId, ['record.read']);
    const record = visibleRecord(request, recordId, ['recordId']);
    needButton(request, record, id);
    const acts = gate.table(tableId).doorActs;
    if (removes ? !acts?.deletes : !set?.every(({ fieldId }) => acts?.writes.has(fieldId))) throw new AppError('notAllowed', 'Your role does not allow this');
    if (removes) { trashRecords(stage, request.table, [recordId]); return; }
    // Everything first, so that a field that doesn't fit any more stops all of it. Whoever published this may name the people in it (`needPublishRights`).
    const cells = (set ?? []).map(({ fieldId, to }) => [fieldId, cellFor(stage, gate, fieldId, to)] as const);
    for (const [fieldId, cell] of cells) stage.setCell(tableId, recordId, fieldId, cell, true);
  });
}
function cellFor(stage: Stage, gate: Gate, fieldId: Id<'field'>, to: FieldDefault | null): StoredCell {
  const field = stage.schema.fields.get(fieldId);
  // An option or a person that is gone must not empty the cell.
  if (!field || !fitsWritten(stage.db, field, to)) return noLonger();
  return to === null ? validateCell(field, null) : defaultCell(stage, field, to, gate.cause.userId) ?? noLonger();
}
