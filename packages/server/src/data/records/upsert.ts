import { AppError, READ_ONLY_TYPES } from '@sharetable/shared';
import type { Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import { isEmptyCell } from '../cells/context.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { addRecord } from './create.ts';
import { openRequest } from './request.ts';
import type { WriteRequest } from './request.ts';
import { checkFields, noChange, readValues, unknownField, writeCells } from './values.ts';
import type { SentFields } from './values.ts';

export interface UpsertInput { tableId: Id<'table'>; matchBy: readonly Id<'field'>[]; records: readonly { fields: SentFields }[]; convertText?: boolean }
interface Upserted { ids: Id<'record'>[]; created: Id<'record'>[] }

/**
 * Updates the record whose `matchBy` fields have the sent values, or creates one. Only visible records and readable fields count,
 * so a hidden match leads to a second record. Two entries of one request with the same values end up in the same record.
 */
export function upsertIn(stage: Stage, gate: Gate, input: UpsertInput): Upserted {
  const request = openRequest(stage, gate, input.tableId, ['record.update', 'record.create'], input.convertText);
  const matching = new Set(input.matchBy);
  input.matchBy.forEach((id, index) => {
    const field = request.table.fields.find((one) => one.id === id);
    if (!field || request.sight.field(request.table.id, id) === 'hidden') throw unknownField(['matchBy', index]);
    if (READ_ONLY_TYPES.has(field.type) || field.type === 'attachment') throw new AppError('invalidRequest', 'Records cannot be matched by this type of field', { path: ['matchBy', index] });
  });
  input.records.forEach(({ fields }, index) => {
    checkFields(request, request.table, fields, ['records', index, 'fields'], matching);
    for (const id of matching) if (!Object.hasOwn(fields, id)) throw new AppError('invalidRequest', 'The value to match by is missing', { path: ['records', index, 'fields', id] });
  });

  const fields = [...matching].flatMap((id) => stage.schema.fields.get(id) ?? []);
  const byKey = new Map<string, Id<'record'>[]>();
  const remember = (record: StoredRecord): void => {
    const key = keyOf(request, fields, (id) => record.cells[id] ?? null);
    if (key === null) return;
    const same = byKey.get(key);
    if (same) same.push(record.id);
    else byKey.set(key, [record.id]);
  };
  for (const record of stage.records(request.table.id)) if (request.sight.row(record)) remember(record);

  const created: Id<'record'>[] = [];
  const ids = input.records.map((sent, index) => {
    const path = ['records', index, 'fields'];
    const cells = readValues(request, sent.fields, path);
    for (const id of matching) if (isEmptyCell(cells.get(id))) throw new AppError('invalidValue', 'An empty value matches nothing', { path: [...path, id] });
    const key = keyOf(request, fields, (id) => cells.get(id) ?? null);
    // Asked again, because an earlier entry of this request can have moved a link away.
    const found = (byKey.get(key ?? '') ?? []).flatMap((id) => stage.record(request.table.id, id) ?? []).filter((record) => keyOf(request, fields, (id) => record.cells[id] ?? null) === key);
    if (found.length > 1) throw new AppError('conflict', 'Several records have these values', { path: ['records', index] });
    const [match] = found;
    if (match) {
      for (const id of matching) cells.delete(id);
      writeCells(request, match, cells, path);
      return match.id;
    }
    for (const id of matching) if (request.sight.field(request.table.id, id) !== 'editable') throw noChange([...path, id]);
    const id = addRecord(request, cells, ['records', index]);
    const record = stage.record(request.table.id, id);
    if (record) remember(record);
    created.push(id);
    return id;
  });
  return { ids, created };
}

/** null: one of the values is empty. Lists count as the same in any order, and links the person can't see are left out. */
function keyOf({ stage, sight }: WriteRequest, fields: readonly Field[], cellOf: (id: Id<'field'>) => StoredCell): string | null {
  const parts: unknown[] = [];
  for (const field of fields) {
    const cell = cellOf(field.id);
    const part = field.type !== 'link' ? cell : ((cell ?? []) as Id<'record'>[]).filter((id) => { const linked = stage.record(field.options.tableId, id); return linked && sight.link(linked); });
    if (isEmptyCell(part)) return null;
    parts.push(Array.isArray(part) ? [...part].sort() : part);
  }
  return JSON.stringify(parts);
}
