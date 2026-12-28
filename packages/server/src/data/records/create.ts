import { AppError, newId } from '@sharetable/shared';
import type { Id, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { defaultsBeside } from './defaults.ts';
import { openRequest } from './request.ts';
import type { WriteRequest } from './request.ts';
import { Sight } from './sight.ts';
import { checkFields, readValues, writeCells } from './values.ts';
import type { Cells, Path, SentFields } from './values.ts';

export interface CreateInput {
  tableId: Id<'table'>; records: readonly { fields: SentFields }[]; convertText?: boolean;
  /** The form these records come from. */ formId?: string; /** The link to it. */ formLinkId?: Id<'formLink'>;
  /** Whoever creates them need not see them afterwards: a form takes records in. */ mayBeUnseen?: boolean;
}

/** Creates records inside a transaction that is already open. The answer has their IDs in the order of the request. */
export function createIn(stage: Stage, gate: Gate, input: CreateInput): Id<'record'>[] {
  const request = openRequest(stage, gate, input.tableId, ['record.create'], input.convertText);
  input.records.forEach(({ fields }, index) => checkFields(request, request.table, fields, ['records', index, 'fields']));
  return input.records.map(({ fields }, index) => {
    const id = addRecord(request, readValues(request, fields, ['records', index, 'fields']), ['records', index], input.mayBeUnseen);
    if (input.formId !== undefined) stage.subjects.set(id, { formId: input.formId, ...(input.formLinkId ? { formLinkId: input.formLinkId } : {}) });
    return id;
  });
}

/** One new record with these cells, and the default values of all other fields. `path` is its place in the request. */
export function addRecord(request: WriteRequest, cells: Cells, path: Path, mayBeUnseen = false): Id<'record'> {
  const { stage, gate, table } = request;
  const record = emptyRecord(stage, table.id, gate.cause.userId);
  for (const [fieldId, cell] of defaultsBeside(request, cells)) stage.setCell(table.id, record.id, fieldId, cell, true);
  writeCells(request, record, cells, [...path, 'fields']);
  // Whoever fills in a form by link sees no records at all, so the question makes no sense there.
  if (!mayBeUnseen && gate.actor.kind !== 'formLink') stage.checkAtEnd(() => mustBeVisible(stage, gate, record, path));
  return record.id;
}
/** The next record of a table, with nothing in it yet. */
export function emptyRecord(stage: Stage, tableId: Id<'table'>, by: Id<'user'> | null): StoredRecord {
  const next = prepared(stage.db, 'UPDATE tables SET next_number = next_number + 1 WHERE id = ? RETURNING next_number').get(tableId);
  const record: StoredRecord = {
    id: newId('record'), tableId, number: Number(next?.['next_number']) - 1, revision: 1, cells: {}, createdAt: stage.now, createdBy: by, modifiedAt: stage.now, modifiedBy: by,
  };
  stage.create(record);
  return record;
}
/** After the recalculation, because access rules can read formulas. */
function mustBeVisible(stage: Stage, gate: Gate, { id, tableId }: StoredRecord, path: Path): void {
  const record = stage.record(tableId, id);
  if (record && !new Sight(stage, gate).keeps(record)) throw new AppError('notAllowed', 'You could not see this record after creating it', { path });
}
