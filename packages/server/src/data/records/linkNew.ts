import { AppError } from '@sharetable/shared';
import type { Id, StoredCell } from '@sharetable/shared';
import { validateCell } from '../cells/validate.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { createIn } from './create.ts';
import { openRequest } from './request.ts';
import { refuseIfChanged } from './revisions.ts';
import { visibleRecord } from './update.ts';
import { checkFields, readValues, writeCells } from './values.ts';

type RecordId = Id<'record'>;
export interface LinkNewInput {
  tableId: Id<'table'>; recordId: RecordId; fieldId: Id<'field'>;
  /** The whole new content of the cell, in this order. Whoever has only a name is made. */ links: readonly ({ id: RecordId } | { name: string })[]; ifRevision?: number | undefined;
}

/**
 * Makes the records that are missing and links them, all in the transaction that is open. The link needs what every change of this cell needs, behind a page
 * too. The new records need the person's own right in the other table: a page that offers its records says nothing about making some.
 */
export function linkNewIn(stage: Stage, gate: Gate, { tableId, recordId, fieldId, links, ifRevision }: LinkNewInput): { id: RecordId; created: RecordId[] } {
  const request = openRequest(stage, gate, tableId, ['record.update']);
  const known = links.flatMap((one) => ('id' in one ? [one.id] : []));
  checkFields(request, request.table, { [fieldId]: known }, ['fields']);
  const field = stage.schema.fields.get(fieldId);
  if (field?.type !== 'link') throw new AppError('invalidValue', 'Only a field for links takes new records', { path: ['fields', fieldId] });
  const record = visibleRecord(request, recordId, []);
  if (ifRevision !== undefined) refuseIfChanged(request, record, ifRevision, [fieldId], []);
  readValues(request, { [fieldId]: known }, ['fields']);

  const [target, first] = [field.options.tableId, stage.schema.tables.get(field.options.tableId)?.primaryFieldId];
  if (!first) throw new Error(`The table that field ${fieldId} links to has no first field`);
  const names = links.flatMap((one) => ('name' in one ? [one.name] : []));
  const created = names.length === 0 ? [] : createIn(stage, gate.through({ via: 'base' }), { tableId: target, convertText: true, records: names.map((name) => ({ fields: { [first]: name } })) });
  const left = [...created];
  const all = links.map((one) => ('id' in one ? one.id : left.shift()));
  writeCells({ ...request, justMade: new Set(created) }, record, new Map([[fieldId, validateCell(field, all) as StoredCell]]), ['fields']);
  return { id: recordId, created };
}
