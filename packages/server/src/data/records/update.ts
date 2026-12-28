import { AppError } from '@sharetable/shared';
import type { Id, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { openRequest } from './request.ts';
import type { WriteRequest } from './request.ts';
import { refuseIfChanged } from './revisions.ts';
import { checkFields, readValues, writeCells } from './values.ts';
import type { Path, SentFields } from './values.ts';

export interface UpdateInput {
  tableId: Id<'table'>; records: readonly { id: Id<'record'>; fields: SentFields; ifRevision?: number | undefined }[]; convertText?: boolean;
}

/** Changes only the sent fields, inside a transaction that is already open. */
export function updateIn(stage: Stage, gate: Gate, input: UpdateInput): Id<'record'>[] {
  const request = openRequest(stage, gate, input.tableId, ['record.update'], input.convertText);
  const seen = new Set<Id<'record'>>();
  input.records.forEach(({ id, fields }, index) => {
    checkFields(request, request.table, fields, ['records', index, 'fields']);
    if (seen.has(id)) throw new AppError('invalidRequest', 'This record is in the request twice', { path: ['records', index, 'id'] });
    seen.add(id);
  });
  // Before the first change, so that one record of the request can't make another one visible.
  input.records.forEach(({ id, fields, ifRevision }, index) => {
    const record = visibleRecord(request, id, ['records', index, 'id']);
    if (ifRevision !== undefined) refuseIfChanged(request, record, ifRevision, Object.keys(fields) as Id<'field'>[], ['records', index]);
  });
  return input.records.map(({ id, fields }, index) => {
    const path = ['records', index, 'fields'];
    const record = stage.record(request.table.id, id);
    if (!record) throw new Error(`Record ${id} disappeared while it was changed`);
    writeCells(request, record, readValues(request, fields, path), path);
    return id;
  });
}

export function visibleRecord({ stage, sight, table }: WriteRequest, id: Id<'record'>, path: Path): StoredRecord {
  const record = stage.record(table.id, id);
  if (!record || !sight.row(record)) throw unknownRecord(path);
  return record;
}
export const unknownRecord = (path: Path): AppError => new AppError('notFound', 'This record does not exist', { path });
