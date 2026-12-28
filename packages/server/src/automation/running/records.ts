import { AppError, isId } from '@sharetable/shared';
import type { Expression, FieldWrite, Id, OutputRecord, Step } from '@sharetable/shared';
import { outputRecords, placeOf } from '../../data/automations/outputs.ts';
import type { Gate } from '../../data/gate.ts';
import type { Stage } from '../../data/memory/stage.ts';
import { findRecords } from '../../data/automations/find.ts';
import { createOnce, deleteRecords, updateAdding } from '../../data/records/write.ts';
import { filledFilter } from './conditions.ts';
import { StepFailure } from './failures.ts';
import { forField } from './given.ts';
import type { Doing, Result } from './steps.ts';
import { entriesOf } from './text.ts';
import { evaluate, sourceOf } from './values.ts';

type StepOf<T extends Step['type']> = Extract<Step, { type: T }>;

/**
 * May write everything in the base, but adds no options to a select field: a typing error in some text would become an option that nobody
 * wanted. A text without an option fails the step instead.
 */
function writingGate(doing: Doing): Gate {
  const gate = doing.createGate(doing.actor);
  return {
    ...gate,
    table: (tableId) => { const access = gate.table(tableId); return { ...access, permissions: new Set([...access.permissions].filter((permission) => permission !== 'schema.manage')) }; },
  };
}

interface Written { fields: Record<Id<'field'>, unknown>; add: Record<Id<'field'>, unknown> }
/** The values of the fields as the data layer can convert them. In the history an added value looks like in the step: { add: ... }. */
function valuesOf(doing: Doing, tableId: Id<'table'>, writes: Readonly<Record<string, FieldWrite>>): Written {
  const written: Written = { fields: {}, add: {} };
  const shown: Record<string, unknown> = {};
  (doing.input as Record<string, unknown>)['fields'] = shown;
  for (const field of doing.fieldsOf(tableId, Object.keys(writes))) {
    const write = writes[field.id] as FieldWrite;
    const adds = 'add' in write;
    const expression = adds ? write.add : write;
    const value = evaluate(expression, doing.scope);
    shown[field.id] = adds ? { add: value } : value;
    written[adds ? 'add' : 'fields'][field.id] = forField(field, { value, source: sourceOf(expression, doing.scope) }, doing.scope.base);
  }
  return written;
}

/** Saves the step together with the records, so after a restart it is either done or not. */
function savedWith<T extends OutputRecord>(doing: Doing, gate: Gate, tableId: Id<'table'>, finish: (record: OutputRecord) => T): { output(): T; alongside(written: { records: readonly { id: Id<'record'> }[] }, stage: Stage): void } {
  let output: T | undefined;
  return {
    output() { if (!output) throw new Error('A write has ended without its record'); return output; },
    alongside({ records }, stage) {
      const record = stage.record(tableId, records[0]?.id as Id<'record'>);
      if (!record) throw new Error('A written record is missing');
      output = finish(outputRecords(stage, gate, doing.address())(record));
      doing.save(output);
    },
  };
}

export function createRecord({ tableId, fields: writes, uniqueBy, whenExists }: StepOf<'createRecord'>, doing: Doing): Result<'createRecord'> {
  doing.input = { tableId, ...(uniqueBy.length > 0 ? { uniqueBy, whenExists } : {}) };
  doing.mustHaveTable(tableId);
  doing.fieldsOf(tableId, uniqueBy);
  const values = valuesOf(doing, tableId, writes);
  const gate = writingGate(doing);
  let isNew = true;
  const saved = savedWith(doing, gate, tableId, (record) => ({ ...record, created: isNew }));
  createOnce(doing.store, gate, { tableId, ...values, uniqueBy, whenExists }, (written, stage) => { isNew = written.created.length > 0; saved.alongside(written, stage); });
  return { output: saved.output(), saved: true };
}

export function updateRecord({ tableId, recordId, fields: writes }: StepOf<'updateRecord'>, doing: Doing): Result<'updateRecord'> {
  const id = recordIn(doing, tableId, recordId);
  const values = valuesOf(doing, tableId, writes);
  const gate = writingGate(doing);
  const saved = savedWith(doing, gate, tableId, (record) => record);
  updateAdding(doing.store, gate, { tableId, id, ...values }, saved.alongside);
  return { output: saved.output(), saved: true };
}

export function deleteRecord({ tableId, recordId }: StepOf<'deleteRecord'>, doing: Doing): Result<'deleteRecord'> {
  const id = recordIn(doing, tableId, recordId);
  const output = { id };
  deleteRecords(doing.store, doing.createGate(doing.actor), { tableId, ids: [id] }, () => { doing.save(output); });
  return { output, saved: true };
}

export async function find({ tableId, by, limit }: StepOf<'findRecords'>, doing: Doing): Promise<Result<'findRecords'>> {
  doing.input = { tableId, by, limit };
  doing.mustHaveTable(tableId);
  const wanted = by.kind === 'view' ? { viewId: by.viewId } : { filter: filledFilter(by.filter, tableId, doing.scope) };
  doing.input = { tableId, ...wanted, limit };
  const gate = doing.createGate(doing.actor);
  try {
    return { output: { records: await findRecords(doing.store, gate, tableId, { by: wanted, limit }, doing.address(), doing.turns) } };
  } catch (error) {
    if (by.kind === 'view' && error instanceof AppError && error.code === 'notFound' && error.path?.[0] === 'viewId') throw doing.missing('view', by.viewId);
    throw error;
  }
}

/** The one record a step is about: an ID, a linked record or a found one, also as the only entry of a list. */
function recordIn(doing: Doing, tableId: Id<'table'>, given: Expression): Id<'record'> {
  doing.input = { tableId };
  const value = evaluate(given, doing.scope);
  const entries = entriesOf(value);
  const [entry] = entries;
  const id = typeof entry === 'object' && entry !== null && 'id' in entry ? entry.id : typeof entry === 'string' ? entry.trim() : entry;
  doing.input = { tableId, recordId: entries.length > 1 ? value : id ?? null };
  doing.mustHaveTable(tableId);
  if (entries.length === 0) throw new StepFailure('There is no record to work on: the value for “Record” is empty.');
  if (entries.length > 1) throw new StepFailure(`This step works on one record, but the value for “Record” has ${entries.length}. Put the step into a repeating group.`);
  if (!isId('record', id)) throw new StepFailure('The value for “Record” is not the ID of a record.');
  switch (placeOf(doing.store, tableId, id)) {
    case 'here': return id;
    case 'trash': throw new StepFailure('The record is in the trash. Restore it, then run the automation again.');
    case 'otherTable': throw new StepFailure('The record is in another table than this step works on.');
    case 'nowhere': throw new StepFailure('This record does not exist any more.');
  }
}
