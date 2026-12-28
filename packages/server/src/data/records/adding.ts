import { AppError, phrase } from '@sharetable/shared';
import type { Field, Id, Permission, StoredCell, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { addRecord } from './create.ts';
import { openRequest } from './request.ts';
import type { WriteRequest } from './request.ts';
import { visibleRecord } from './update.ts';
import { checkFields, readValues, writeCells } from './values.ts';
import type { Cells, SentFields } from './values.ts';

/** `add`: these values join what is in the cell. Read and written in one transaction, so two writers never overwrite each other's list. */
interface Writes { tableId: Id<'table'>; fields: SentFields; add: SentFields }
export interface AddingInput extends Writes { id: Id<'record'> }
export interface CreateOnceInput extends Writes {
  /** Empty: always a new record. */ uniqueBy: readonly Id<'field'>[];
  /** What is written into a record that has the key already. */ whenExists: 'addOnly' | 'update' | 'keep';
}
const NOTHING: Cells = new Map();

/** Texts are converted. Works inside a transaction that is already open, like everything here. */
export function updateAddingIn(stage: Stage, gate: Gate, input: AddingInput): Id<'record'> {
  const { request, cells, added } = open(stage, gate, input, ['record.update']);
  const record = visibleRecord(request, input.id, ['id']);
  writeCells(request, record, joined(stage, record, cells, added), []);
  return input.id;
}

/** Creates a record unless there is one with the same values in the fields of the key. Then that one is used. */
export function createOnceIn(stage: Stage, gate: Gate, input: CreateOnceInput): { id: Id<'record'>; created: boolean } {
  const { request, cells, added } = open(stage, gate, input, ['record.create', 'record.update']);
  const found = input.uniqueBy.length > 0 ? findByKey(request, input.uniqueBy, cells) : undefined;
  if (!found) return { id: addRecord(request, joined(stage, null, cells, added), []), created: true };
  const isKey = new Set(input.uniqueBy);
  const set = input.whenExists === 'update' ? new Map([...cells].filter(([id]) => !isKey.has(id))) : NOTHING;
  writeCells(request, found, joined(stage, found, set, input.whenExists === 'keep' ? NOTHING : added), []);
  return { id: found.id, created: false };
}

function open(stage: Stage, gate: Gate, { tableId, fields, add }: Writes, permissions: readonly Permission[]): { request: WriteRequest; cells: Cells; added: Cells } {
  const request = openRequest(stage, gate, tableId, permissions, true);
  checkFields(request, request.table, fields, []);
  checkFields(request, request.table, add, []);
  return { request, cells: readValues(request, fields, []), added: readValues(request, add, []) };
}

function joined(stage: Stage, record: StoredRecord | null, cells: Cells, added: Cells): Cells {
  const all = new Map(cells);
  for (const [id, more] of added) {
    const field = fieldOf(stage, id);
    if (field.type !== 'link' && field.type !== 'multiSelect' && field.type !== 'multiUser') throw new AppError('invalidValue', 'Only a field for several values can be added to', { path: [id] });
    const list = [...new Set([...(record?.cells[id] ?? []) as string[], ...(more ?? []) as string[]])];
    if (field.type === 'link' && field.options.single && list.length > 1) throw new AppError('invalidValue', 'This field takes one record and already has another one', { path: [id] });
    all.set(id, list as StoredCell);
  }
  return all;
}

function findByKey({ stage, table }: WriteRequest, uniqueBy: readonly Id<'field'>[], cells: Cells): StoredRecord | undefined {
  const keys = uniqueBy.map((id) => {
    const field = fieldOf(stage, id);
    const cell = cells.get(id) ?? null;
    if (field.type === 'attachment') throw new AppError('invalidValue', 'Files cannot be part of the unique key', { path: [id] });
    if (cell === null) throw new AppError('invalidValue', 'This field is part of the unique key, so it needs a value', { path: [id] });
    return { field, cell };
  });
  const found: StoredRecord[] = [];
  for (const record of candidates(stage, table.id, keys)) if (keys.every(({ field, cell }) => sameItems(record.cells[field.id] ?? null, cell))) found.push(record);
  if (found.length > 1) throw new AppError('conflict', phrase('{length} records have the same unique key. Merge them or delete all but one', { length: String(found.length) }));
  return found[0];
}
/** A link leads straight to the few records that can have the key. Without one the whole table is looked at. */
function candidates(stage: Stage, tableId: Id<'table'>, keys: readonly { field: Field; cell: StoredCell }[]): Iterable<StoredRecord> {
  for (const { field, cell } of keys) {
    if (field.type === 'link') return [...stage.linking(field, cell as Id<'record'>[])].flatMap((id) => stage.record(tableId, id) ?? []);
  }
  return stage.records(tableId);
}
/** Lists count as the same in any order. */
const sameItems = (a: StoredCell, b: StoredCell): boolean =>
  (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && new Set([...a, ...b] as unknown[]).size === a.length : a === b);
function fieldOf(stage: Stage, id: Id<'field'>): Field {
  const field = stage.schema.fields.get(id);
  if (!field) throw new Error(`Field ${id} is missing`);
  return field;
}
