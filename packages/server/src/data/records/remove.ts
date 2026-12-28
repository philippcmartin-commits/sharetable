import type { Id } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { openRequest } from './request.ts';
import { readTrashed, restoreRecords as bringBack, trashRecords } from './trash.ts';
import type { EmptiedLink } from './trash.ts';
import { unknownRecord, visibleRecord } from './update.ts';

export interface IdsInput { tableId: Id<'table'>; ids: readonly Id<'record'>[] }
interface Restored { ids: Id<'record'>[]; emptiedLinks: EmptiedLink[] }

/** Moves records to the trash, inside a transaction that is already open. */
export function deleteIn(stage: Stage, gate: Gate, input: IdsInput): Id<'record'>[] {
  const request = openRequest(stage, gate, input.tableId, ['record.delete']);
  input.ids.forEach((id, index) => visibleRecord(request, id, ['ids', index]));
  const ids = [...new Set(input.ids)];
  trashRecords(stage, request.table, ids);
  return ids;
}

/** Needs the permission that deleting needed, and only finds what the person could see. */
export function restoreIn(stage: Stage, gate: Gate, input: IdsInput): Restored {
  const request = openRequest(stage, gate, input.tableId, ['record.delete']);
  const ids = [...new Set(input.ids)];
  const trashed = readTrashed(stage, request.table, ids);
  input.ids.forEach((id, index) => {
    const record = trashed.get(id);
    if (!record || !request.sight.row(record)) throw unknownRecord(['ids', index]);
  });
  const emptiedLinks = bringBack(stage, request.table, trashed).filter(({ fieldId }) => request.sight.field(request.table.id, fieldId) !== 'hidden');
  return { ids, emptiedLinks };
}
